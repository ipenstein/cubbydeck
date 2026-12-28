import { start, ok, step } from './helpers.mjs';
const { ctx, p, errors } = await start('f');
const d = p.locator('dialog[open]');
const LONG = 'Ein sehr langer Lesezeichentitel hier';
const tip = p.locator('.tooltip');
const vis = () => tip.isVisible();
const W = (n) => p.locator('.widget', { has: p.locator('h2', { hasText: new RegExp('^' + n) }) });
const away = async () => {
  await p.mouse.move(750, 880);
  await p.waitForTimeout(500);
};
const inside = async () => {
  const b = await tip.boundingBox();
  return b.x >= 0 && b.y >= 0 && b.x + b.width <= p.viewportSize().width && b.y + b.height <= p.viewportSize().height;
};
const view = async (v) => {
  await W('Lesezeichenleiste').getByRole('button', { name: 'Widget einstellen' }).click();
  await d.getByLabel('Darstellung').selectOption(v);
  await d.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(300);
  await away();
};
const long = () => W('Lesezeichenleiste').locator('.entry', { hasText: LONG }),
  short = () => W('Lesezeichenleiste').locator('.entry', { hasText: 'GitHub' });
await step('tiles', async () => {
  await long().hover();
  await p.waitForTimeout(200);
  ok((await vis()) && (await tip.textContent()) === LONG, 'cut off tile shows full title');
  ok(await inside(), 'in window');
  await short().hover();
  await p.waitForTimeout(250);
  ok(!(await vis()), 'short tile shows none');
  ok((await p.locator('.entry[title]').count()) === 0, 'no system tooltip');
});
await step('click hides', async () => {
  await long().hover();
  await p.waitForTimeout(200);
  await p.mouse.down();
  await p.waitForTimeout(50);
  ok(!(await vis()), 'hidden on press');
  await p.mouse.move(750, 880);
  await p.mouse.up();
  await away();
});
await step('list', async () => {
  await view('list');
  await long().hover();
  await p.waitForTimeout(250);
  ok(!(await vis()), 'fitting list title shows none');
});
await step('icons', async () => {
  await view('icons');
  await short().hover();
  await p.waitForTimeout(250);
  ok((await vis()) && (await tip.textContent()) === 'GitHub', 'icons only: always');
  await away();
  ok(!(await vis()), 'leaves');
  await view('tiles');
});
await step('keyboard', async () => {
  await short().focus();
  await p.keyboard.press('Tab');
  for (let i = 0; i < 10 && (await tip.textContent()) !== LONG; i++) {
    await p.keyboard.press('Tab');
    await p.waitForTimeout(60);
  }
  ok((await vis()) && (await tip.textContent()) === LONG, 'by keyboard focus');
  await p.keyboard.press('Escape');
  ok(!(await vis()), 'escape hides');
});
await step('widget title at top edge', async () => {
  await away();
  await W('Home').getByRole('button', { name: 'Widget einstellen' }).click();
  const T = 'Mein ' + 'sehr '.repeat(20) + 'langer Titel';
  await d.getByLabel('Titel').fill(T);
  await d.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(300);
  await away();
  await W('Mein').locator('h2').hover();
  await p.waitForTimeout(250);
  ok((await vis()) && (await tip.textContent()) === T && (await inside()), 'widget title');
  ok(await tip.evaluate((e) => e.classList.contains('below')), 'flips below');
  await W('Mein')
    .locator('header')
    .dragTo(p.locator('#board'), { sourcePosition: { x: 80, y: 15 }, targetPosition: { x: 100, y: 600 } });
  await p.waitForTimeout(300);
});
await step('search hits + right edge', async () => {
  await away();
  await p.evaluate(() =>
    chrome.bookmarks.create({
      parentId: '2',
      title: 'Suchtreffer ' + 'mit viel Text '.repeat(10),
      url: 'https://s.example/',
    }),
  );
  await p.getByRole('searchbox').fill('Suchtreffer');
  await p.waitForTimeout(300);
  await p.locator('.search-hits a').hover();
  await p.waitForTimeout(250);
  ok((await vis()) && (await inside()), 'search hit');
});
await step('scroll and removal', async () => {
  await p.keyboard.press('Escape');
  await away();
  await long().hover();
  await p.waitForTimeout(200);
  ok(await vis(), 'shown');
  await p.evaluate(async (t) => {
    const [n] = await chrome.bookmarks.search({ title: t });
    await chrome.bookmarks.remove(n.id);
  }, LONG);
  await p.waitForTimeout(400);
  ok(!(await vis()), 'gone when bookmark disappears');
});
ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
