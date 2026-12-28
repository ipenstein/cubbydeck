import { start, ok, step, colsOf, overlaps } from './helpers.mjs';
const { ctx, p, errors } = await start('d');
const d = p.locator('dialog[open]');
const J = JSON.stringify;
const cols = () => colsOf(p);
const W = (n) => p.locator('.widget', { has: p.locator('h2', { hasText: new RegExp('^' + n + '$') }) });
const box = (n) => W(n).boundingBox();
await p.setViewportSize({ width: 2560, height: 1300 });
// Board wie in Version 1.1 gespeichert: eine Liste von ids je Spalte
await step('1.1 board', async () => {
  const want = await p.evaluate(async () => {
    for (let i = 0; i < 30; i++)
      await chrome.bookmarks.create({ parentId: '1', title: 'L' + i, url: 'https://l' + i + '.example/' });
    const { profiles, ...b } = (await chrome.storage.local.get('board')).board;
    const by = (n) =>
      [...document.querySelectorAll('.widget')].find((w) => w.querySelector('h2').textContent === n).dataset.id;
    const six = [['Uhr', 'Suche'], ['Lesezeichenleiste'], ['Home', 'Stream'], ['Games'], [], ['Notizen']];
    await chrome.storage.local.set({ board: { ...b, layouts: { 6: six.map((c) => c.map(by)) }, base: 6, by: 'x' } });
    return six;
  });
  await p.reload();
  await p.waitForTimeout(600);
  ok(J(await cols()) === J(want), '1.1 arrangement kept', J(await cols()));
  ok((await overlaps(p)) === 0, 'no overlaps');
});
const pull = async (n, dx, up = true) => {
  const b = await box(n);
  await p.mouse.move(b.x + b.width + 9, b.y + 60);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width + dx / 2, b.y + 70, { steps: 4 });
  await p.mouse.move(b.x + b.width + dx, b.y + 70, { steps: 4 });
  if (up) {
    await p.mouse.up();
    await p.waitForTimeout(400);
  }
};
await step('resize', async () => {
  const b = await box('Lesezeichenleiste');
  await pull('Lesezeichenleiste', 400);
  const a = await box('Lesezeichenleiste');
  ok(Math.abs(a.width - (2 * b.width + 18)) < 2, 'two columns wide', a.width);
  ok(a.height < b.height * 0.65, 'gets shorter', [b.height, a.height]);
  ok(a.y === b.y, 'stays on top');
  const h = await box('Home');
  ok(Math.abs(h.y - (a.y + a.height + 18)) < 1.5, 'Home directly below', J([h, a]));
  ok((await overlaps(p)) === 0, 'no overlaps');
  await p.mouse.move(5, 5);
  const c = await cols();
  await p.reload();
  await p.waitForTimeout(500);
  ok(J(await cols()) === J(c) && (await box('Lesezeichenleiste')).width === a.width, 'survives reload');
});
await step('drag wide', async () => {
  const b = await box('Lesezeichenleiste');
  await p.mouse.move(b.x + 500, b.y + 18);
  await p.mouse.down();
  await p.mouse.move(b.x + 800, b.y + 40, { steps: 5 });
  await p.mouse.move(b.x + 500 + 3 * 423, b.y + 500, { steps: 8 });
  await p.mouse.up();
  await p.waitForTimeout(400);
  const c = await cols();
  ok(c[4].includes('Lesezeichenleiste'), 'moves by grabbed column', J(c));
  ok((await overlaps(p)) === 0, 'no overlaps');
  const n = await box('Notizen'),
    l = await box('Lesezeichenleiste');
  ok(l.y > n.y + n.height, 'below notes');
});
await step('narrow item above wide', async () => {
  await W('Games')
    .locator('header')
    .dragTo(p.locator('#board'), { sourcePosition: { x: 80, y: 15 }, targetPosition: { x: 4 * 423 + 60, y: 30 } });
  await p.waitForTimeout(400);
  const g = await box('Games'),
    l = await box('Lesezeichenleiste');
  ok(Math.abs(g.x - l.x) < 1 && g.y < l.y, 'fills gap above', J([g, l]));
  ok((await overlaps(p)) === 0, 'no overlaps');
});
await step('escape drag', async () => {
  const c = J(await cols());
  const b = await box('Home');
  await p.mouse.move(b.x + 90, b.y + 15);
  await p.mouse.down();
  await p.mouse.move(b.x + 900, b.y + 300, { steps: 6 });
  await p.keyboard.press('Escape');
  await p.mouse.up();
  await p.waitForTimeout(400);
  ok(J(await cols()) === c, 'escape restores');
});
await step('keys', async () => {
  const g = () => W('Lesezeichenleiste').locator('.grip');
  await g().focus();
  const y = (await box('Lesezeichenleiste')).y;
  await p.keyboard.press('ArrowUp');
  await p.waitForTimeout(200);
  await p.keyboard.press('ArrowUp');
  await p.waitForTimeout(200);
  ok((await box('Lesezeichenleiste')).y < y, 'up');
  await p.keyboard.press('ArrowDown');
  await p.waitForTimeout(200);
  await p.keyboard.press('ArrowDown');
  await p.waitForTimeout(200);
  ok(Math.abs((await box('Lesezeichenleiste')).y - y) < 1, 'down again');
  await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(200);
  ok((await cols())[4].includes('Lesezeichenleiste'), 'stops at edge');
});
await step('narrow window', async () => {
  const c = J(await cols()),
    w = (await box('Lesezeichenleiste')).width;
  for (const v of [1707, 1100, 500]) {
    await p.setViewportSize({ width: v, height: 1300 });
    await p.waitForTimeout(300);
    const x = await cols();
    ok(
      x.flat().length === 7 &&
        (await overlaps(p)) === 0 &&
        (await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)),
      `${v}px fine`,
      J(x),
    );
  }
  await p.setViewportSize({ width: 2560, height: 1300 });
  await p.waitForTimeout(300);
  ok(J(await cols()) === c && (await box('Lesezeichenleiste')).width === w, 'wide arrangement back');
});
await step('settings', async () => {
  await W('Notizen').getByRole('button', { name: 'Widget einstellen' }).click();
  await d.getByLabel('Breite in Spalten').selectOption('3');
  await d.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(300);
  const n = await box('Notizen');
  ok(n.width > 1200 && n.x + n.width <= 2541, '3 wide via settings, moved left', J(n));
  ok((await overlaps(p)) === 0, 'no overlaps');
});
await step('content growth', async () => {
  await p.locator('.notes').fill('x\n'.repeat(20));
  await p.waitForTimeout(300);
  ok((await overlaps(p)) === 0, 'growing note pushes others down');
  await W('Lesezeichenleiste').getByRole('button', { name: 'Einklappen' }).click();
  await p.waitForTimeout(300);
  ok((await overlaps(p)) === 0, 'collapse');
});
await step('undo', async () => {
  const c = J(await cols());
  await W('Lesezeichenleiste').getByRole('button', { name: 'Widget entfernen' }).click();
  await p.waitForTimeout(200);
  await p.getByRole('button', { name: 'Rückgängig' }).click();
  await p.waitForTimeout(400);
  ok(J(await cols()) === c, 'undo keeps place');
});
ok(!errors.length, 'no errors', J(errors));
await ctx.close();
