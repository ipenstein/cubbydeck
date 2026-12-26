import { start, ok, step, overlaps } from './helpers.mjs';
const { ctx, p, errors } = await start('j');
const near = (a, b, t = 2) => Math.abs(a - b) <= t;
const J = JSON.stringify;
const W = (n) => p.locator('.widget', { has: p.locator('h2', { hasText: new RegExp('^' + n + '$') }) });
const L = 'Lesezeichenleiste';
const box = () => W(L).boundingBox();
await p.evaluate(async () => {
  for (let i = 0; i < 160; i++)
    await chrome.bookmarks.create({ parentId: '1', title: 'L' + i, url: 'https://l' + i + '.example/' });
});
await p.waitForTimeout(500);
const reset = async () => {
  const b = await box();
  await p.mouse.move(b.x + 200, b.y + b.height + 9);
  await W(L).getByRole('button', { name: 'Höhe wieder automatisch' }).click();
  await p.waitForTimeout(300);
};
const grab = async (at) => {
  await p.evaluate((at) => {
    const w = document.querySelector('.view-tiles').closest('.widget');
    scrollBy(0, w.getBoundingClientRect().bottom + 9 - at);
  }, at);
  await p.waitForTimeout(200);
  const b = await box();
  const y = b.y + b.height + 9;
  await p.mouse.move(b.x + 200, y);
  await p.mouse.down();
  return y;
};
for (const [at, dir] of [
  [800, -1],
  [800, 1],
  [450, -1],
])
  await step(`grab at ${at}, ${dir}`, async () => {
    const b0 = await box();
    ok(b0.height > 3000, 'long widget', b0.height);
    const y = await grab(at);
    await p.mouse.move(b0.x + 200, y + 5 * dir);
    await p.waitForTimeout(250);
    let b = await box();
    ok(near(b.y + b.height + 9, y + 5 * dir, 7), 'lower edge stays at pointer', J([b, y]));
    await p.mouse.move(b0.x + 200, y - 150, { steps: 10 });
    await p.waitForTimeout(250);
    b = await box();
    ok(near(b.y + b.height + 9, y - 150, 7), 'follows pointer', J([b, y]));
    await p.mouse.up();
    await p.waitForTimeout(400);
    const a = await box();
    ok(near(a.height, b.height) && a.y + a.height > 100 && a.y < 900, 'still visible after release', J(a));
    ok((await overlaps(p)) === 0, 'no overlaps');
    await reset();
  });
await step('press only', async () => {
  const y = await grab(700);
  const s = await p.evaluate(() => scrollY);
  await p.mouse.up();
  await p.waitForTimeout(250);
  ok((await p.evaluate(() => scrollY)) === s && (await box()).height > 3000, 'pressing alone changes nothing');
});
await step('width', async () => {
  await p.evaluate(() => {
    const w = document.querySelector('.view-tiles').closest('.widget');
    scrollBy(0, w.getBoundingClientRect().bottom - 500);
  });
  await p.waitForTimeout(200);
  const b = await box();
  const x = b.x + b.width + 9;
  await p.mouse.move(x, 400);
  await p.mouse.down();
  await p.mouse.move(x + 200, 400, { steps: 5 });
  await p.mouse.move(x + 450, 400, { steps: 5 });
  await p.waitForTimeout(500);
  let a = await box();
  ok(a.width > b.width * 1.8 && a.height < b.height * 0.7, 'wider and shorter');
  ok(a.y + a.height >= 398, 'still at pointer', J(a));
  await p.mouse.up();
  await p.waitForTimeout(400);
  a = await box();
  ok(a.y + a.height > 100, 'visible after release', J(a));
});
await step('keyboard', async () => {
  await W(L).locator('.height-resizer').focus();
  await p.keyboard.press('ArrowUp');
  await p.waitForTimeout(400);
  const a = await box();
  ok(a.height <= 811 && a.y + a.height > 100 && a.y + a.height <= 900, 'visible by keyboard', J(a));
});
ok(!errors.length, 'no errors', J(errors));
await ctx.close();
