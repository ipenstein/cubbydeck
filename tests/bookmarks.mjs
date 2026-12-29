import { start, ok, step } from './helpers.mjs';

/* Sorting, moving and managing bookmarks and folders in the widget */
const { ctx, p, errors } = await start('bookmarks');
const J = JSON.stringify;
const W = (n) => p.locator('.widget', { has: p.locator('h2', { hasText: new RegExp(`^${n}$`) }) });
const bar = W('Lesezeichenleiste');
const li = (w, n) => w.locator('.bookmarks > li', { has: p.locator('.label', { hasText: new RegExp(`^${n}$`) }) });
const names = (w) => w.locator('.bookmarks .label').allTextContents();
const stored = (title) => p.evaluate(async (name) => {
  const hit = (await chrome.bookmarks.search({ title: name })).find((n) => !n.url);
  return (await chrome.bookmarks.getChildren(hit.id)).map((n) => n.title);
}, title);
const wait = (ms = 250) => p.waitForTimeout(ms);
const dialog = p.locator('dialog[open]');
const undo = () => p.locator('.toast').last().getByRole('button', { name: 'Rückgängig' }).click();
const edit = async (w, n) => { await li(w, n).hover(); await li(w, n).locator('.edit').click(); await dialog.waitFor(); };
/** Drags to a place in the target, given as shares of its size. Returns the class that shows the landing place. */
async function drag(from, to, x, y, drop = true) {
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await p.mouse.down();
  await p.mouse.move(a.x + a.width / 2 + 8, a.y + a.height / 2 + 8, { steps: 3 });
  await p.mouse.move(b.x + b.width * x, b.y + b.height * y, { steps: 6 });
  await p.mouse.move(b.x + b.width * x + 1, b.y + b.height * y); // entering a widget is reported first, then the place in it
  await wait(80);
  const mark = await p.evaluate(() => document.querySelector('.drop-before, .drop-after, .drop-into')?.className.match(/drop-\w+/)[0] ?? null);
  if (!drop) await p.keyboard.press('Escape');
  await p.mouse.up();
  await wait();
  return mark;
}

await step('sort a list', async () => {
  const w = W('Home');
  ok(J(await names(w)) === J(['Router', 'NAS', 'Unterordner']), 'order before', J(await names(w)));
  let m = await drag(li(w, 'Router'), li(w, 'NAS'), 0.5, 0.8);
  ok(m === 'drop-after' && J(await names(w)) === J(['NAS', 'Router', 'Unterordner']), 'down', m + J(await names(w)));
  m = await drag(li(w, 'Unterordner'), li(w, 'NAS'), 0.5, 0.2);
  ok(m === 'drop-before' && J(await names(w)) === J(['Unterordner', 'NAS', 'Router']), 'folder to the top', m + J(await names(w)));
  ok(J(await stored('Home')) === J(['Unterordner', 'NAS', 'Router']), 'stored in the browser');
  m = await drag(li(w, 'NAS'), li(w, 'Router'), 0.5, 0.2);
  ok(m === null && (await names(w))[1] === 'NAS', 'no mark where it already is', m);
  ok(await p.locator('.toast').count() === 0, 'sorting needs no message');
});
await step('sort tiles', async () => {
  const m = await drag(li(bar, 'GitHub'), li(bar, 'Script'), 0.9, 0.5);
  ok(m === 'drop-after' && J((await names(bar)).slice(0, 3)) === J(['Extensions', 'Script', 'GitHub']), 'tile', m + J(await names(bar)));
  const back = await drag(li(bar, 'GitHub'), li(bar, 'Extensions'), 0.1, 0.5);
  ok(back === 'drop-before' && (await names(bar))[0] === 'GitHub', 'tile to the front', back);
});
await step('cancel', async () => {
  const before = J(await names(bar));
  const m = await drag(li(bar, 'GitHub'), li(bar, 'Script'), 0.9, 0.5, false);
  ok(m && J(await names(bar)) === before, 'Escape changes nothing', J(await names(bar)));
  ok(await p.locator('.drop-before, .drop-after, .drop-into, .dragging').count() === 0, 'no marks left');
});
await step('into a folder', async () => {
  const w = W('Home');
  const m = await drag(li(w, 'Router'), li(w, 'Unterordner'), 0.5, 0.5);
  ok(m === 'drop-into' && J(await stored('Unterordner')) === J(['Tief', 'Router']), 'moved', m + J(await stored('Unterordner')));
  ok((await p.locator('.toast').last().textContent()).includes('„Router“ nach „Unterordner“ verschoben'), 'message');
  await undo(); await wait();
  ok(J(await names(w)) === J(['Unterordner', 'NAS', 'Router']), 'undo', J(await names(w)));
  await li(w, 'Unterordner').locator('.entry').click(); await wait();
  const out = await drag(li(w, 'Tief'), w.locator('.crumb'), 0.5, 0.5);
  ok(out === 'drop-into' && (await stored('Home')).includes('Tief'), 'out again over the back button', out);
  const into = await drag(li(W('Stream'), 'Netflix'), w.locator('.empty'), 0.5, 0.5);
  ok(into === 'drop-into' && J(await stored('Unterordner')) === J(['Netflix']), 'into an empty folder', into);
  await w.locator('.crumb').click(); await wait();
});
await step('between widgets', async () => {
  const m = await drag(li(W('Stream'), 'YouTube'), li(W('Games'), 'Minecraft'), 0.5, 0.2);
  ok(m === 'drop-before' && J(await names(W('Games'))) === J(['YouTube', 'Minecraft']), 'moved', m + J(await names(W('Games'))));
  const own = await drag(li(bar, 'Home'), li(W('Home'), 'NAS'), 0.5, 0.1);
  ok(own === null && (await names(bar)).includes('Home'), 'not into itself', own);
});
await step('new folder', async () => {
  const w = W('Games');
  await w.getByRole('button', { name: 'Lesezeichen oder Ordner hinzufügen' }).click();
  const menu = p.locator('.menu.popup.placed:popover-open');
  await menu.waitFor();
  const [a, b] = [await w.getByRole('button', { name: 'Lesezeichen oder Ordner hinzufügen' }).boundingBox(), await menu.boundingBox()];
  ok(Math.abs(b.y - a.y - a.height - 6) < 2 && b.x >= 0 && b.x + b.width <= 1500, 'menu at the button', J([a, b]));
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter');
  await dialog.getByRole('button', { name: 'Hinzufügen' }).click();
  ok(await dialog.getByText('Gib einen Namen').isVisible(), 'needs a name');
  await dialog.getByLabel('Name des Ordners').fill('Neu <b>');
  await dialog.getByRole('button', { name: 'Hinzufügen' }).click(); await wait();
  ok((await names(w)).at(-1) === 'Neu <b>', 'created here', J(await names(w)));
  const plus = w.getByRole('button', { name: 'Lesezeichen oder Ordner hinzufügen' });
  await plus.click(); await plus.click(); await wait(100);
  ok(await menu.count() === 0, 'second click closes the menu');
});
await step('rename and position', async () => {
  const w = W('Games');
  await edit(w, 'Neu <b>');
  ok(await dialog.getByRole('button', { name: 'Nach hinten' }).isDisabled(), 'last one can only go forward');
  await dialog.getByRole('button', { name: 'Nach vorne' }).click();
  await dialog.getByRole('button', { name: 'Nach vorne' }).click();
  ok(await dialog.getByText('1 von 3').isVisible(), 'position shown');
  ok(await p.evaluate(() => document.activeElement.textContent) === 'Nach hinten', 'focus kept at the end');
  ok((await names(w)).at(-1) === 'Neu <b>', 'nothing moves before saving');
  await dialog.getByLabel('Name des Ordners').fill('Retro');
  await dialog.getByRole('button', { name: 'Speichern' }).click(); await wait();
  ok(J(await names(w)) === J(['Retro', 'YouTube', 'Minecraft']), 'saved', J(await names(w)));
  await edit(w, 'Retro');
  await dialog.getByRole('button', { name: 'Nach hinten' }).click();
  await dialog.getByRole('button', { name: 'Speichern' }).click(); await wait();
  ok(J(await names(w)) === J(['YouTube', 'Retro', 'Minecraft']), 'one back', J(await names(w)));
});
await step('delete an empty folder', async () => {
  await edit(W('Games'), 'Retro');
  await dialog.getByRole('button', { name: 'Löschen' }).click(); await wait();
  ok(await dialog.count() === 0 && !(await names(W('Games'))).includes('Retro'), 'without a question');
});
await step('delete a full folder and undo', async () => {
  const before = await names(bar);
  const inHome = await names(W('Home'));
  await edit(bar, 'Home');
  await dialog.getByRole('button', { name: 'Löschen' }).click(); await wait();
  ok((await dialog.textContent()).includes(`Einträge darin: ${inHome.length + 1}`), 'counts all levels', await dialog.textContent());
  await dialog.getByRole('button', { name: 'Abbrechen' }).click(); await wait();
  ok(J(await names(bar)) === J(before), 'cancel keeps it');
  await edit(bar, 'Home');
  await dialog.getByRole('button', { name: 'Löschen' }).click(); await wait();
  await dialog.getByRole('button', { name: 'Löschen' }).click(); await wait(400);
  ok(!(await names(bar)).includes('Home') && await p.getByText('Dieser Ordner existiert nicht mehr').isVisible(), 'deleted');
  await undo(); await wait(500);
  ok(J(await names(bar)) === J(before), 'back in place', J(await names(bar)));
  ok(J(await stored('Unterordner')) === J(['Netflix']), 'with subfolders');
  ok(J(await names(W('Home'))) === J(inHome), 'its own widget shows it again', J(await names(W('Home'))));
  await p.reload(); await p.waitForSelector('.bookmarks'); await wait(400);
  ok(J(await names(W('Home'))) === J(inHome), 'also after a reload');
});
await step('context menu', async () => {
  const menu = p.locator('.menu.popup.placed:popover-open');
  const pick = async (w, n, action) => {
    await li(w, n).click({ button: 'right', position: { x: 30, y: 20 } });
    await menu.getByRole('button', { name: action }).click();
    await wait();
  };
  const games = await names(W('Games'));
  await li(W('Games'), 'YouTube').click({ button: 'right', position: { x: 30, y: 20 } });
  await menu.waitFor();
  const [a, b] = [await li(W('Games'), 'YouTube').boundingBox(), await menu.boundingBox()];
  ok(Math.abs(b.x - a.x - 30) < 2 && Math.abs(b.y - a.y - 20) < 2, 'opens at the pointer', J([a, b]));
  ok(J(await menu.getByRole('button').allTextContents()) === J(['In neuem Tab öffnen', 'Adresse kopieren', 'Bearbeiten', 'Verschieben nach …', 'Löschen']), 'options of a bookmark');
  ok(await p.locator('#context-menu:popover-open').count() === 0, 'not the menu of the background');
  await p.keyboard.press('Escape');
  ok(await menu.count() === 0, 'Escape closes it');
  const allowed = (init) => li(W('Games'), 'YouTube').evaluate((el, x) => el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, ...x })), init);
  ok(await allowed({ shiftKey: true }) && await menu.count() === 0, 'Shift leaves the menu to the browser');

  const options = async (w, n) => {
    await li(w, n).click({ button: 'right', position: { x: 30, y: 20 } });
    await menu.waitFor();
    const texts = await menu.getByRole('button').allTextContents();
    await p.keyboard.press('Escape');
    return texts.slice(0, -3);
  };
  ok(J(await options(bar, 'Script')) === J(['Adresse kopieren']), 'a script has no tab', J(await options(bar, 'Script')));
  await p.evaluate(async () => {
    const make = async (title, count) => {
      const { id } = await chrome.bookmarks.create({ parentId: '1', title });
      for (let i = 0; i < count; i++) await chrome.bookmarks.create({ parentId: id, title: `T${i}`, url: `http://127.0.0.1:8123/${title}${i}` });
      return id;
    };
    const few = await make('Wenige', 3);
    await chrome.bookmarks.create({ parentId: few, title: 'Skript', url: 'javascript:alert(1)' });
    await make('Viele', 16);
    await make('Leer', 0);
  });
  await wait(400);
  ok(J(await options(bar, 'Wenige')) === J(['Alle öffnen (3)']) && J(await options(bar, 'Leer')) === '[]', 'folders open their pages');
  /** Addresses of the tabs to the right of this one, and whether this one is still in front. */
  const opened = async () => p.evaluate(async () => {
    const here = await chrome.tabs.getCurrent();
    const tabs = (await chrome.tabs.query({ windowId: here.windowId })).filter((x) => x.index > here.index);
    return { active: here.active, ids: tabs.map((x) => x.id), count: tabs.length };
  });
  const closeAll = async () => p.evaluate((ids) => chrome.tabs.remove(ids), (await opened()).ids);
  await p.bringToFront();
  const url = p.url();
  await pick(bar, 'Wenige', 'Alle öffnen');
  let now = await opened();
  ok(now.count === 3 && now.active && p.url() === url, 'in the background, right beside', J(now));
  await closeAll();
  await pick(bar, 'Viele', 'Alle öffnen');
  ok((await dialog.textContent()).includes('„Viele“ enthält 16 Lesezeichen'), 'asks if there are many');
  await dialog.getByRole('button', { name: 'Abbrechen' }).click(); await wait();
  ok((await opened()).count === 0, 'opens none of them');
  await pick(W('Home'), 'Router', 'In neuem Tab öffnen');
  now = await opened();
  ok(now.count === 1 && now.active, 'opens one', J(now));
  await closeAll();
  await p.evaluate(() => { navigator.clipboard.writeText = async (x) => { window.copied = x; }; });
  await pick(W('Home'), 'Router', 'Adresse kopieren');
  ok(await p.evaluate(() => window.copied) === 'http://127.0.0.1:8123/router', 'copies the address');
  await p.evaluate(async () => {
    for (const title of ['Wenige', 'Viele', 'Leer']) await chrome.bookmarks.removeTree((await chrome.bookmarks.search({ title }))[0].id);
  });
  await wait(400);

  await pick(W('Games'), 'YouTube', 'Bearbeiten');
  ok(await dialog.getByLabel('Adresse').inputValue() === 'https://youtube.com/', 'edits a bookmark');
  await dialog.getByRole('button', { name: 'Abbrechen' }).click(); await wait();

  await pick(W('Games'), 'YouTube', 'Verschieben nach');
  ok(await dialog.locator('select option:checked').textContent().then((x) => x.trim()) === 'Games', 'starts with its folder');
  await dialog.getByRole('button', { name: 'Verschieben' }).click(); await wait();
  ok(J(await names(W('Games'))) === J(games), 'its own folder changes nothing', J(await names(W('Games'))));
  const choose = (n) => dialog.locator('select').evaluate((el, name) => {
    el.value = [...el.options].find((o) => o.textContent.trim() === name).value;
    el.dispatchEvent(new Event('change'));
  }, n);
  await pick(W('Games'), 'YouTube', 'Verschieben nach');
  await choose('Home');
  await dialog.getByRole('button', { name: 'Verschieben' }).click(); await wait();
  ok((await names(W('Home'))).at(-1) === 'YouTube' && !(await names(W('Games'))).includes('YouTube'), 'moves a bookmark', J(await names(W('Home'))));
  await undo(); await wait();
  ok(J(await names(W('Games'))) === J(games), 'undo');

  await pick(bar, 'Home', 'Verschieben nach');
  const offered = await dialog.locator('select option').evaluateAll((all) => all.map((o) => o.textContent.trim()));
  ok(offered.includes('Games') && !offered.includes('Home') && !offered.includes('Unterordner'), 'a folder can not go into itself', J(offered));
  await choose('Neuer Ordner …');
  await dialog.getByLabel('Name des neuen Ordners').fill('Archiv');
  await dialog.getByRole('button', { name: 'Verschieben' }).click(); await wait();
  ok(J(await stored('Archiv')) === J(['Home']) && !(await names(bar)).includes('Home'), 'moves a folder into a new one', J(await stored('Archiv')));
  await undo(); await wait();
  ok((await names(bar)).includes('Home'), 'and back');

  await pick(bar, 'Home', 'Löschen');
  ok((await dialog.textContent()).includes('Einträge darin'), 'asks before deleting a full folder');
  await dialog.getByRole('button', { name: 'Abbrechen' }).click(); await wait();
  await pick(W('Games'), 'YouTube', 'Löschen');
  ok(!(await names(W('Games'))).includes('YouTube'), 'deletes a bookmark');
  await undo(); await wait();
  ok(J(await names(W('Games'))) === J(games), 'undo brings it back');

  await li(W('Games'), 'YouTube').locator('.entry').focus();
  await p.keyboard.press('ContextMenu'); await wait();
  ok(await menu.count() === 1, 'also with the keyboard');
  await p.keyboard.press('Escape');
});
await step('links still work', async () => {
  await li(W('Home'), 'Unterordner').locator('.entry').click(); await wait();
  ok(await W('Home').locator('.crumb').isVisible(), 'folder opens');
  await W('Home').locator('header').dragTo(W('Games').locator('header'), { sourcePosition: { x: 60, y: 18 }, targetPosition: { x: 60, y: 6 } });
  ok(await p.locator('.widget').count() > 5, 'widgets can still be dragged');
});
ok(!errors.length, 'no errors', J(errors));
await ctx.close();
