import { start, ok, step } from './helpers.mjs';

const { ctx, p, errors } = await start('descriptions');
const add = p.locator('#add-menu');
const context = p.locator('#context-menu');
const focused = () => p.evaluate(() => document.activeElement.getAttribute('aria-label'));
const isInside = (box) => box.x >= 0 && box.y >= 0 && box.x + box.width <= p.viewportSize().width && box.y + box.height <= p.viewportSize().height;

await step('texts', async () => {
  const missing = await p.evaluate(async () => {
    const { WIDGETS } = await import('./widgets/index.js');
    const found = [];
    for (const lang of ['de', 'en']) {
      const texts = await (await fetch(`_locales/${lang}/messages.json`)).json();
      for (const { label } of Object.values(WIDGETS)) {
        for (const key of [`${label}Short`, `${label}Long`]) if (!texts[key]?.message) found.push(`${lang} ${key}`);
      }
    }
    return found;
  });
  ok(!missing.length, 'every widget is described in both languages', missing.join());
});

await step('menus', async () => {
  await p.locator('[popovertarget=add-menu]').click();
  const buttons = await add.locator('button').evaluateAll((all) => all.map((el) => ({
    text: el.querySelector('small').textContent, description: el.getAttribute('aria-description'), cut: el.scrollWidth > el.clientWidth })));
  ok(buttons.length === 13 && buttons.every((b) => b.text && b.text === b.description && !b.cut), 'each entry has a description', JSON.stringify(buttons));
  ok(isInside(await add.boundingBox()), 'fits into the window');
  const lines = await add.locator('small').evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight))));
  ok(Math.max(...lines) <= 2, 'descriptions take two lines at most', lines.join());
  await add.locator('button').first().focus();
  await p.keyboard.press('ArrowRight');
  const right = await focused();
  await p.keyboard.press('ArrowLeft');
  ok(right === 'Medikamente' && await focused() === 'Lesezeichen', 'left and right switch columns', right);
  await p.keyboard.press('ArrowDown');
  ok(await focused() === 'Suche', 'down goes to the next entry', await focused());
  await p.keyboard.press('Escape');
  await p.mouse.click(700, 890, { button: 'right' });
  await p.waitForTimeout(150);
  ok(await context.locator('small').count() === 13 && isInside(await context.boundingBox()), 'right-click menu too');
  await p.keyboard.press('Escape');
});

await step('small window', async () => {
  await p.setViewportSize({ width: 420, height: 420 });
  await p.locator('[popovertarget=add-menu]').click();
  ok(isInside(await add.boundingBox()), 'stays inside', JSON.stringify(await add.boundingBox()));
  await add.getByRole('button', { name: 'Willkommen', exact: true }).scrollIntoViewIfNeeded();
  const box = await add.getByRole('button', { name: 'Willkommen', exact: true }).boundingBox();
  ok(isInside(box), 'the last entry can be reached', JSON.stringify(box));
  await p.keyboard.press('Escape');
  await p.setViewportSize({ width: 1500, height: 900 });
});

await step('settings', async () => {
  await p.locator('[popovertarget=add-menu]').click();
  await add.getByRole('button', { name: 'Pomodoro', exact: true }).click();
  const widget = p.locator('.widget', { has: p.getByRole('heading', { name: 'Pomodoro' }) });
  await widget.hover();
  await widget.getByRole('button', { name: 'Widget einstellen' }).click();
  const text = await p.locator('dialog .hint').first().textContent();
  ok(text.startsWith('Du arbeitest eine feste Zeit'), 'the longer text is on top', text);
});

ok(!errors.length, 'no errors', errors.join());
await ctx.close();
