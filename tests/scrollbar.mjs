import { start, ok, step } from './helpers.mjs';
const { ctx, p, errors } = await start('l', true, { ignoreDefaultArgs: ['--hide-scrollbars'] });
const J = JSON.stringify;
const L = 'Lesezeichenleiste';
await ctx.addInitScript(() => {
  window.__e = [];
  addEventListener('error', (e) => __e.push(e.message));
});
const W = (n) => p.locator('.widget', { has: p.locator('h2', { hasText: new RegExp('^' + n + '$') }) });
const errs = async () => {
  const e = await p.evaluate(() => {
    const x = __e;
    window.__e = [];
    return x;
  });
  return e;
};
await p.evaluate(async () => {
  for (let i = 0; i < 60; i++)
    await chrome.bookmarks.create({ parentId: '1', title: 'L' + i, url: 'https://l' + i + '.example/' });
});
await p.reload();
await p.waitForTimeout(600);
ok(await p.evaluate(() => document.documentElement.scrollHeight > innerHeight), 'page scrolls');
const w0 = await p.evaluate(() => document.querySelector('#toolbar').clientWidth);
let e = await errs();
ok(!e.length, 'load', J(e));
for (const n of ['Einklappen', 'Ausklappen']) {
  await W(L).getByRole('button', { name: n }).click();
  await p.waitForTimeout(400);
  e = await errs();
  ok(!e.length, n, J(e));
  if (n === 'Einklappen')
    ok(
      (await p.evaluate(() => document.querySelector('#toolbar').clientWidth)) === w0,
      'width independent of scrollbar',
    );
}
for (const w of [1520, 1515, 1140, 1125, 1110, 760, 2400]) {
  await p.setViewportSize({ width: w, height: 900 });
  await p.waitForTimeout(150);
}
e = await errs();
ok(!e.length, 'window sizes', J(e));
await p.setViewportSize({ width: 1500, height: 900 });
await p.waitForTimeout(200);
await p.locator('.notes').fill('x\n'.repeat(80));
await p.waitForTimeout(200);
await p.locator('.notes').fill('');
await p.waitForTimeout(200);
e = await errs();
ok(!e.length, 'note grows', J(e));
await p.evaluate(() => {
  const w = document.querySelector('.view-tiles').closest('.widget');
  scrollBy(0, w.getBoundingClientRect().bottom - 700);
});
await p.waitForTimeout(100);
const b = await W(L).boundingBox();
await p.mouse.move(b.x + 90, b.y + b.height + 9);
await p.mouse.down();
for (let i = 0; i < 30; i++) await p.mouse.move(b.x + 90, b.y + b.height - i * 20);
await p.mouse.up();
await p.waitForTimeout(400);
e = await errs();
ok(!e.length, 'drag height', J(e));
await p.evaluate(() => scrollTo(0, 0));
ok(
  await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
  'no sideways scrolling',
);
await step('background keeps still', async () => {
  await p.evaluate(async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1600, height: 500 });
    const c = canvas.getContext('2d');
    for (let x = 0; x < 1600; x += 20) { c.fillStyle = `hsl(${x} 70% ${x % 40 ? 40 : 70}%)`; c.fillRect(x, 0, 20, 500); }
    await chrome.storage.local.set({ backgroundImage: canvas.toDataURL('image/jpeg', 0.9) });
    const { board } = await chrome.storage.local.get('board');
    board.widgets = {};
    await chrome.storage.local.set({ board });
  });
  for (const background of ['image', 'default']) {
    await p.evaluate(async (value) => {
      const { board } = await chrome.storage.local.get('board');
      board.settings.background = value;
      await chrome.storage.local.set({ board });
    }, background);
    await p.reload();
    await p.waitForTimeout(500);
    const shot = async (height) => {
      const bar = await p.evaluate((h) => {
        document.body.style.minHeight = h;
        return innerWidth - document.documentElement.clientWidth;
      }, height);
      await p.waitForTimeout(150);
      return { bar, png: (await p.screenshot({ clip: { x: 0, y: 100, width: 1400, height: 700 } })).toString('base64') };
    };
    const [without, with_] = [await shot(''), await shot('3000px')];
    ok(without.bar === 0 && with_.bar > 0, `${background}: scrollbar comes`, J([without.bar, with_.bar]));
    ok(without.png === with_.png, `${background}: same picture`);
  }
});
ok(!errors.length, 'no errors', J(errors));
await ctx.close();
