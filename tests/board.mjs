import { start, ok, step, colsOf, overlaps } from './helpers.mjs';
const { ctx, p, errors } = await start('a');
const cols = () => colsOf(p);
const W = (n) => p.locator('.widget', { has: p.locator('h2', { hasText: new RegExp('^' + n + '$') }) });

await p.locator('.type-clock').hover();
await step('drag', async () => {
  const b = JSON.stringify(await cols());
  await W('Stream')
    .locator('header')
    .dragTo(W('Notizen').locator('header'), { sourcePosition: { x: 80, y: 18 }, targetPosition: { x: 80, y: 6 } });
  await p.waitForTimeout(300);
  const a = await cols();
  ok(a[0].includes('Stream'), 'drag moves widget', b + ' -> ' + JSON.stringify(a));
  await p.reload();
  await p.waitForSelector('.widget');
  await p.waitForTimeout(300);
  ok(JSON.stringify(await cols()) === JSON.stringify(a), 'order survives reload');
});
await step('grip drag', async () => {
  await W('Games')
    .locator('.grip')
    .dragTo(p.locator('#board'), { targetPosition: { x: 1085, y: 500 } });
  await p.waitForTimeout(300);
  ok((await cols())[2].at(-1) === 'Games', 'drag by grip to column bottom', JSON.stringify(await cols()));
});
await step('keys', async () => {
  const g = W('Games').locator('.grip');
  await g.focus();
  await p.keyboard.press('ArrowLeft');
  await p.waitForTimeout(150);
  await p.keyboard.press('ArrowLeft');
  await p.waitForTimeout(150);
  ok((await cols())[0].includes('Games'), 'arrow keys move, focus kept', JSON.stringify(await cols()));
});
await step('notes', async () => {
  const p2 = await ctx.newPage();
  await p2.goto('chrome://newtab/');
  await p2.waitForSelector('.notes');
  await p.locator('.notes').click();
  await p.keyboard.type('Milch kaufen <b>x</b>', { delay: 15 });
  await p.waitForTimeout(600);
  ok((await p.locator('.notes').inputValue()) === 'Milch kaufen <b>x</b>', 'typing intact');
  ok((await p2.locator('.notes').inputValue()) === 'Milch kaufen <b>x</b>', 'note syncs to other tab');
  await p2.close();
});
await step('remove+undo', async () => {
  await W('Notizen').getByRole('button', { name: 'Widget entfernen' }).click();
  await p.waitForTimeout(200);
  ok((await W('Notizen').count()) === 0, 'removed');
  await p.getByRole('button', { name: 'Rückgängig' }).click();
  await p.waitForTimeout(300);
  ok((await p.locator('.notes').inputValue()) === 'Milch kaufen <b>x</b>', 'undo restores note text');
});
await step('collapse', async () => {
  await W('Home').getByRole('button', { name: 'Einklappen' }).click();
  await p.waitForTimeout(350);
  ok(!(await W('Home').locator('.widget-body').isVisible()), 'collapsed');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(350);
  ok(await W('Home').locator('.widget-body').isVisible(), 'expanded by keyboard');
});
await step('folder nav', async () => {
  await W('Home').getByRole('button', { name: 'Unterordner', exact: true }).click();
  await p.waitForTimeout(200);
  ok(await W('Home').getByText('Tief').isVisible(), 'subfolder opens');
  await W('Home').locator('.crumb').click();
  await p.waitForTimeout(200);
  ok(await W('Home').getByText('Router').isVisible(), 'back');
});
await step('external change', async () => {
  await p.evaluate(async () => {
    const [f] = await chrome.bookmarks.search({ title: 'Home' });
    await chrome.bookmarks.create({ parentId: f.id, title: 'Von außen', url: 'https://a.example/' });
  });
  await p.waitForTimeout(300);
  ok(await W('Home').getByText('Von außen').isVisible(), 'bookmark saved in folder appears');
});
await step('add bookmark', async () => {
  await W('Home').getByRole('button', { name: 'Lesezeichen oder Ordner hinzufügen' }).click();
  await p.locator('.menu.popup:popover-open').getByRole('button', { name: 'Lesezeichen' }).click();
  const d = p.locator('dialog[open]');
  await d.getByLabel('Adresse').fill('not a url');
  await d.getByRole('button', { name: 'Hinzufügen' }).click();
  ok(await d.getByText('gültige Adresse').isVisible(), 'invalid url message');
  await d.getByLabel('Adresse').fill('localhost:3000/x');
  await d.getByRole('button', { name: 'Hinzufügen' }).click();
  await p.waitForTimeout(300);
  ok((await W('Home').locator('a[href="https://localhost:3000/x"]').count()) === 1, 'bookmark added');
});
await step('edit+delete', async () => {
  const li = W('Home').locator('li', { hasText: 'Router' });
  await li.hover();
  await li.locator('.edit').click();
  await p.locator('dialog[open]').getByLabel('Titel').fill('Fritzbox');
  await p.locator('dialog[open]').getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(300);
  ok(await W('Home').getByText('Fritzbox').isVisible(), 'edited');
  const l2 = W('Home').locator('li', { hasText: 'Fritzbox' });
  await l2.hover();
  await l2.locator('.edit').click();
  await p.locator('dialog[open]').getByRole('button', { name: 'Löschen' }).click();
  await p.waitForTimeout(300);
  ok((await W('Home').getByText('Fritzbox').count()) === 0, 'deleted');
  await p.getByRole('button', { name: 'Rückgängig' }).click();
  await p.waitForTimeout(300);
  ok((await W('Home').locator('li').first().textContent()).includes('Fritzbox'), 'undo at old position');
});
await step('settings', async () => {
  await W('Stream').getByRole('button', { name: 'Widget einstellen' }).click();
  const d = p.locator('dialog[open]');
  await d.getByLabel('Darstellung').selectOption('icons');
  await d.locator('[value=pink]').check();
  await d.getByLabel('Titel').fill('TV');
  await d.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(300);
  ok((await W('TV').locator('.view-icons').count()) === 1, 'widget settings saved');
});
await step('add widget', async () => {
  await p.getByRole('button', { name: 'Widget hinzufügen' }).click();
  await p.locator('#add-menu').getByRole('button', { name: 'Lesezeichen', exact: true }).click();
  const d = p.locator('dialog[open]');
  await d.getByRole('combobox', { name: /^Ordner/ }).selectOption('new');
  await d.getByRole('button', { name: 'Hinzufügen' }).click();
  ok(await d.getByText('Gib einen Namen').isVisible(), 'folder name required');
  await d.getByLabel('Name des neuen').fill('Arbeit');
  await d.getByRole('button', { name: 'Hinzufügen' }).click();
  await p.waitForTimeout(400);
  ok((await W('Arbeit').count()) === 1, 'widget with new folder');
});
await step('search', async () => {
  await p.getByRole('searchbox').fill('mine');
  await p.waitForTimeout(300);
  ok((await p.locator('.search-hits a').count()) === 1, 'search finds bookmark');
  await p.keyboard.press('ArrowDown');
  ok((await p.evaluate(() => document.activeElement.textContent)) === 'Minecraft', 'arrow to hit');
  await p.keyboard.press('Escape');
  await p.getByRole('searchbox').fill('');
});
await step('missing folder', async () => {
  await p.evaluate(async () => {
    const [f] = await chrome.bookmarks.search({ title: 'Games' });
    await chrome.bookmarks.removeTree(f.id);
  });
  await p.waitForTimeout(300);
  ok(await p.getByText('Dieser Ordner existiert nicht mehr').isVisible(), 'missing folder message');
});
await step('special links', async () => {
  await p.locator('a', { hasText: 'Script' }).first().click();
  ok(await p.getByText('Bookmarklets funktionieren').isVisible(), 'bookmarklet message');
  await p.locator('a', { hasText: 'Extensions' }).first().click();
  await p.waitForTimeout(500);
  ok(p.url().startsWith('chrome://extensions'), 'chrome:// link opens', p.url());
});
ok(!errors.length, 'no console errors', JSON.stringify(errors));
await ctx.close();
