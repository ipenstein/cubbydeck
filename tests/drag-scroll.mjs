import { start, ok, step, colsOf, overlaps } from './helpers.mjs';

const { ctx, p, errors } = await start('drag-scroll', true, { hasTouch: true });
const J = JSON.stringify;
const W = (n) => p.locator('.widget', { has: p.locator('h2', { hasText: new RegExp('^' + n + '$') }) });
const L = 'Lesezeichenleiste';
const li = (n) => W(L).locator('.bookmarks > li', { has: p.locator('.label', { hasText: new RegExp('^' + n + '$') }) });
const names = () => W(L).locator('.label').allTextContents();
const y = () => p.evaluate(() => scrollY);
const wait = (ms = 250) => p.waitForTimeout(ms);
const top = () => p.evaluate(() => {
  scrollTo(0, 0);
  document.querySelectorAll('.widget-body').forEach((el) => el.scrollTo(0, 0));
});
/** Presses the button on an element and moves a little, so that dragging begins. */
const grab = async (el, x = 60, dy = 15) => {
  const b = await el.boundingBox();
  await p.mouse.move(b.x + x, b.y + dy);
  await p.mouse.down();
  await p.mouse.move(b.x + x + 10, b.y + dy + 10, { steps: 3 });
  return { x: b.x + x + 10, y: b.y + dy + 10 };
};

await p.evaluate(async () => {
  for (let i = 0; i < 90; i++) await chrome.bookmarks.create({ parentId: '1', title: `L${i}`, url: `https://l${i}.example/` });
});
await p.reload();
await p.waitForSelector('.widget');
await wait(500);

await step('wheel with a widget', async () => {
  await grab(W('Stream').locator('header'));
  ok(await p.locator('.ghost').count() === 1, 'a copy follows the pointer');
  await p.mouse.move(700, 450, { steps: 4 });
  await p.mouse.wheel(0, 500);
  await wait();
  ok(await y() === 500, 'the wheel scrolls', String(await y()));
  const g = await p.locator('.ghost').boundingBox();
  ok(Math.abs(g.x - (700 - 60)) < 2 && Math.abs(g.y - (450 - 15)) < 2, 'the copy stays at the pointer', J(g));
  const above = J(await colsOf(p));
  await p.mouse.wheel(0, 5000);
  await wait(400);
  await p.mouse.up();
  await wait(400);
  const [, column] = await colsOf(p);
  ok(above !== J(await colsOf(p)) && column.indexOf('Stream') > column.indexOf(L), 'lands below without moving again', above + J(column));
  ok(await p.locator('.ghost, .dragging, .moving, .grabbing').count() === 0 && await overlaps(p) === 0, 'nothing is left');
});

await step('edges with a widget', async () => {
  await top();
  await grab(W('Games').locator('header'));
  await p.mouse.move(1200, 890, { steps: 4 });
  await wait(700);
  const down = await y();
  ok(down > 80, 'scrolls down at the lower edge', String(down));
  await p.mouse.move(1200, 450);
  await wait(100);
  const rest = await y();
  await wait(300);
  ok(await y() === rest, 'stops away from it');
  await p.mouse.move(1200, 8);
  await wait(900);
  ok(await y() < rest - 80, 'scrolls up at the upper edge', `${rest} ${await y()}`);
  const before = J(await colsOf(p));
  await p.keyboard.press('Escape');
  await p.mouse.up();
  await wait();
  ok(await p.locator('.ghost').count() === 0 && J(await colsOf(p)).includes('Games'), 'Escape cancels', before);
});

await step('wheel with a bookmark', async () => {
  await top();
  const at = await grab(li('GitHub'), 40, 30);
  await p.mouse.move(at.x, 450, { steps: 4 });
  await p.mouse.wheel(0, 400);
  await wait();
  ok(await y() === 400, 'the wheel scrolls', String(await y()));
  const mark = p.locator('.drop-before, .drop-after');
  ok(await mark.count() === 1, 'marks the new place without moving the mouse');
  const beside = await mark.locator('.label').textContent();
  ok(/^L\d/.test(beside), 'which has just come into view', beside);
  const after = (await mark.getAttribute('class')).includes('after');
  await p.mouse.up();
  await wait();
  const list = await names();
  ok(list.indexOf('GitHub') === list.indexOf(beside) + (after ? 1 : -1), 'lands there', J(list.slice(0, 30)));
});

await step('widget with a set height', async () => {
  await top();
  await p.evaluate(async () => {
    const { board } = await chrome.storage.local.get('board');
    const id = Object.values(board.widgets).find((w) => w.config.view === 'tiles').id;
    for (const column of Object.values(board.profiles[0].layouts)) for (const item of column.flat()) if (item.id === id) item.height = 0.6;
    await chrome.storage.local.set({ board: { ...board, by: 'test' } });
  });
  await p.reload();
  await p.waitForSelector('.widget');
  await wait(500);
  const body = W(L).locator('.widget-body');
  const inner = () => body.evaluate((el) => el.scrollTop);
  if (!await W(L).evaluate((el) => el.classList.contains('sized'))) return ok(false, 'has a set height');
  const at = await grab(li('Script'), 40, 30);
  const box = await body.boundingBox();
  await p.mouse.move(at.x, box.y + box.height / 2, { steps: 3 });
  await p.mouse.wheel(0, 150);
  await wait();
  const wheel = await inner();
  ok(wheel === 150, 'the wheel scrolls its content', String(wheel));
  await p.mouse.move(at.x, box.y + box.height - 8, { steps: 3 });
  await wait(700);
  ok(await inner() > wheel + 50, 'its edge does too', String(await inner()));
  await p.keyboard.press('Escape');
  await p.mouse.up();
});

await step('clicks', async () => {
  await top();
  const pages = ctx.pages().length;
  const url = p.url();
  const e = li('Extensions').locator('.entry');
  const b = await e.boundingBox();
  await p.mouse.move(b.x + 20, b.y + 20);
  await p.mouse.down();
  await p.mouse.move(b.x + 40, b.y + 30, { steps: 3 });
  ok(await p.locator('.ghost').count() === 1, 'dragging by the link');
  await p.keyboard.press('Escape');
  await p.mouse.move(b.x + 22, b.y + 21);
  await p.mouse.up();
  await wait();
  ok(p.url() === url && ctx.pages().length === pages, 'dragging opens nothing');
  await W('Games').getByRole('button', { name: 'Einklappen' }).click();
  await wait(400);
  ok(await W('Games').getByRole('button', { name: 'Ausklappen' }).isVisible(), 'buttons in the header still work');
});

await step('touch', async () => {
  await top();
  const cdp = await ctx.newCDPSession(p);
  const touch = (type, x, yy) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: yy }] });
  const b = await li('Script').boundingBox();
  const c = await li('Extensions').boundingBox();
  const [x, yy] = [b.x + 30, b.y + 30];
  const before = await names();
  await touch('touchStart', x, yy);
  await wait(550);
  ok(await p.locator('.ghost').count() === 1, 'holding a finger begins to drag');
  for (let i = 1; i <= 6; i++) await touch('touchMove', x + ((c.x + 5 - x) * i) / 6, yy + ((c.y + 30 - yy) * i) / 6);
  await touch('touchEnd');
  await wait();
  const now = await names();
  ok(now.indexOf('Script') < now.indexOf('Extensions') && before.indexOf('Script') > before.indexOf('Extensions'), 'and drops', J(now.slice(0, 4)));
  const box = await W(L).locator('.widget-body').boundingBox();
  const from = box.y + box.height - 60; // on a bookmark
  await touch('touchStart', x, from);
  for (let i = 1; i <= 8; i++) await touch('touchMove', x, from - i * 30);
  await touch('touchEnd');
  await wait(500);
  ok(await y() + await W(L).locator('.widget-body').evaluate((el) => el.scrollTop) > 100, 'moving it at once scrolls');
  ok(await p.locator('.ghost').count() === 0, 'without dragging');
});

ok(!errors.length, 'no errors', J(errors));
await ctx.close();
