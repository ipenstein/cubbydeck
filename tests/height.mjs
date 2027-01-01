import { start, ok, step, overlaps } from './helpers.mjs';
const { ctx, p, errors } = await start('e');
const d = p.locator('dialog[open]');
const near = (a, b) => Math.abs(a - b) < 1.5;
const W = (n) => p.locator('.widget', { has: p.locator('h2', { hasText: new RegExp('^' + n + '$') }) });
const box = (n) => W(n).boundingBox();
const H = async (n) => (await box(n)).height;
const L = 'Lesezeichenleiste';
const body = (n) => W(n).locator('.widget-body');
const sized = (n) => W(n).evaluate((e) => e.classList.contains('sized'));
const win = async (w, h) => {
  await p.setViewportSize({ width: w, height: h });
  await p.waitForTimeout(300);
};
const pull = async (n, dy) => {
  await W(n).locator('.height-resizer').scrollIntoViewIfNeeded();
  const b = await box(n);
  const x = b.x + 100,
    y = b.y + b.height + 9;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x, y + dy / 2, { steps: 4 });
  await p.mouse.move(x, y + dy, { steps: 4 });
  await p.mouse.up();
  await p.waitForTimeout(350);
};
const reset = async (n) => {
  const b = await box(n);
  await p.mouse.move(b.x + b.width - 60, b.y + b.height + 9);
  await W(n).getByRole('button', { name: 'Höhe wieder automatisch' }).click();
  await p.waitForTimeout(300);
};
await p.evaluate(async () => {
  for (let i = 0; i < 60; i++)
    await chrome.bookmarks.create({ parentId: '1', title: 'L' + i, url: 'https://l' + i + '.example/' });
  const f = await chrome.bookmarks.create({ parentId: '1', title: 'Tiefer' });
  for (let i = 0; i < 60; i++)
    await chrome.bookmarks.create({ parentId: f.id, title: 'T' + i, url: 'https://t' + i + '.example/' });
});
await p.waitForTimeout(400);
await step('migration', async () => {
  await p.evaluate(async () => {
    const { board: b } = await chrome.storage.local.get('board');
    for (const w of Object.values(b.widgets)) if (w.type === 'search') w.dummy = 1;
    const id = document.querySelector('.view-tiles').closest('.widget').dataset.id;
    b.widgets[id].limited = true;
    await chrome.storage.local.set({ board: { ...b, by: 'x' } });
  });
  await p.reload();
  await p.waitForTimeout(500);
  ok((await H(L)) === 810 && (await sized(L)), 'old checkbox kept', await H(L));
  ok(
    (await p.locator('.type-search .height-resizer, .type-clock .height-resizer').count()) === 0,
    'no strip on clock/search',
  );
});
await step('shrink', async () => {
  await p.getByRole('button', { name: 'Widget entfernen' }).first();
  const b0 = await box(L);
  await pull(L, -400);
  const b = await box(L);
  ok(near(b.height, b0.height - 400), 'height follows pointer', [b0.height, b.height]);
  const g = await box('Games');
  ok(near(g.y, b.y + b.height + 18), 'widget below moves up');
  ok((await overlaps(p)) === 0, 'no overlaps');
  await p.evaluate(() => scrollTo(0, 0));
  await p.mouse.move(1495, 5);
  await p.waitForTimeout(300);
  const c = await box(L);
  await p.mouse.move(c.x + 100, c.y + c.height + 9);
  await p.waitForTimeout(300);
  await p.reload();
  await p.waitForTimeout(500);
  ok(near(await H(L), b.height), 'survives reload');
});
await step('other screens', async () => {
  const share = (await H(L)) / 810;
  for (const h of [700, 1300]) {
    await win(1500, h);
    ok(near(await H(L), share * (h - 90)), `same share at ${h}px window`, await H(L));
  }
  await win(1500, 900);
});
await step('scroll', async () => {
  const b = await box(L);
  await p.mouse.move(b.x + 100, b.y + 200);
  await p.mouse.wheel(0, 300);
  await p.waitForTimeout(400);
  ok((await body(L).evaluate((e) => e.scrollTop)) > 200, 'content scrolls');
  await W(L).getByRole('button', { name: 'Tiefer', exact: true }).click();
  await p.waitForTimeout(300);
  await body(L).evaluate((e) => (e.scrollTop = 300));
  await p.waitForTimeout(150);
  const c = await W(L).locator('.crumb').boundingBox(),
    q = await body(L).boundingBox();
  ok(near(c.y, q.y), 'back row sticks');
  await W(L).locator('.crumb').click();
  await p.waitForTimeout(300);
});
await step('limits', async () => {
  await pull(L, -900);
  ok(near(await H(L), 120), 'minimum', await H(L));
  await pull(L, 1500);
  ok(near(await H(L), 810), 'not beyond window', await H(L));
  await win(1500, 1100);
  ok(near(await H(L), 1010), 'then follows bigger window', await H(L));
  await win(1500, 900);
});
await step('reset', async () => {
  await reset(L);
  ok((await H(L)) > 1200 && !(await sized(L)), 'X back to automatic', await H(L));
  const b = await box('Stream');
  await p.mouse.move(b.x + 50, b.y + b.height + 9);
  await p.waitForTimeout(200);
  ok(!(await W('Stream').locator('.height-resizer button').isVisible()), 'no X while automatic');
});
await step('strip disappears after the reset', async () => {
  const bar = () => W('Stream').evaluate((el) => getComputedStyle(el.querySelector('.height-resizer'), '::after').opacity);
  await pull('Stream', 150);
  await reset('Stream');
  await p.mouse.move(1495, 5);
  await p.waitForTimeout(150);
  ok((await bar()) === '0', 'gone after a click', await bar());
  await pull('Stream', 150);
  await W('Stream').locator('.height-resizer').focus();
  await p.keyboard.press('Tab');
  await p.mouse.move(1495, 5);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(300);
  ok((await bar()) === '1', 'stays for the keyboard, as it has the focus', await bar());
  await p.keyboard.press('Tab');
  ok((await bar()) === '0', 'gone when the focus moves on', await bar());
});

await step('taller than content', async () => {
  const h = await H('Stream');
  await pull('Stream', 150);
  ok(near(await H('Stream'), h + 150), 'short widget can be taller', [h, await H('Stream')]);
});
await step('click without moving', async () => {
  await pull('Home', 0);
  ok(!(await sized('Home')), 'click changes nothing');
});
await step('notes fill', async () => {
  await pull('Notizen', 200);
  const t = await p.locator('.notes').boundingBox(),
    b = await body('Notizen').boundingBox();
  const title = await p.locator('.type-notes input.sheet-title').boundingBox();
  ok(t.height >= b.height - title.height - 21, 'text area fills note', [t.height, title.height, b.height]);
  ok(await p.locator('.type-notes .widget-body').evaluate((el) => el.scrollHeight <= el.clientHeight), 'and the title above it causes no scrollbar');
});
await step('collapse', async () => {
  const h = await H('Stream');
  await W('Stream').getByRole('button', { name: 'Einklappen' }).click();
  await p.waitForTimeout(250);
  ok((await H('Stream')) < 50 && !(await W('Stream').locator('.height-resizer').isVisible()), 'collapsed small');
  await W('Stream').getByRole('button', { name: 'Ausklappen' }).click();
  await p.waitForTimeout(250);
  ok((await H('Stream')) === h, 'height back');
});
await step('moving', async () => {
  const h = await H('Stream');
  await W('Stream').locator('.grip').focus();
  await p.keyboard.press('ArrowLeft');
  await p.waitForTimeout(250);
  ok((await H('Stream')) === h, 'moved by key');
  await p.evaluate(() => scrollTo(0, 0));
  await W('Stream')
    .locator('header')
    .dragTo(p.locator('#board'), { sourcePosition: { x: 80, y: 15 }, targetPosition: { x: 60, y: 20 } });
  await p.waitForTimeout(350);
  ok((await H('Stream')) === h, 'dragged');
  await W('Stream').getByRole('button', { name: 'Widget einstellen' }).click();
  ok((await d.getByText('Höhe').count()) === 0, 'checkbox gone');
  await d.getByLabel('Breite in Spalten').selectOption('2');
  await d.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(300);
  const b = await box('Stream');
  ok(b.height === h && b.width > 900, 'widened');
  ok((await overlaps(p)) === 0, 'no overlaps');
});
await step('keyboard', async () => {
  const s = W('Home').locator('.height-resizer');
  const h = await H('Home');
  await s.focus();
  await p.keyboard.press('ArrowDown');
  await p.waitForTimeout(250);
  ok(near(await H('Home'), h + 20), 'arrow +20', [h, await H('Home')]);
  await p.keyboard.press('Tab');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(250);
  ok(!(await sized('Home')), 'reset by keyboard');
});
await step('per column count', async () => {
  const h = await H('Stream');
  await win(2560, 900);
  await reset('Stream');
  await win(1500, 900);
  ok((await H('Stream')) === h, 'separate per number of columns');
});
ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
