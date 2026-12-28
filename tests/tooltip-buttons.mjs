import { start, ok, step } from './helpers.mjs';
const { ctx, p, errors } = await start('g');
const tip = p.locator('.tooltip');
const d = p.locator('dialog[open]');
const W = (n) => p.locator('.widget', { has: p.locator('h2', { hasText: new RegExp('^' + n) }) });
const away = async () => {
  await p.mouse.move(750, 880);
  await p.waitForTimeout(500);
};
const shows = async (l, t) => {
  await l.hover();
  await p.waitForTimeout(250);
  const v = await tip.isVisible();
  const b = v && (await tip.boundingBox());
  ok(
    v && (await tip.textContent()) === t && b.x >= 0 && b.y >= 0 && b.x + b.width <= 1500,
    t,
    v && (await tip.textContent()),
  );
};
await step('header', async () => {
  for (const n of [
    'Verschieben (Pfeiltasten möglich)',
    'Lesezeichen oder Ordner hinzufügen',
    'Widget einstellen',
    'Einklappen',
    'Widget entfernen',
  ])
    await shows(W('Home').getByRole('button', { name: n }), n);
  await shows(W('Home').getByRole('button', { name: 'Widget einstellen' }), 'Widget einstellen');
});
await step('toolbar + bare', async () => {
  await shows(p.locator('#toolbar').getByRole('button', { name: 'Einstellungen' }), 'Einstellungen');
  await p.locator('.type-clock').hover();
  await shows(p.locator('.type-clock').getByRole('button', { name: 'Widget einstellen' }), 'Widget einstellen');
});
await step('collapse', async () => {
  await away();
  await W('Home').getByRole('button', { name: 'Einklappen' }).click();
  await p.waitForTimeout(300);
  await away();
  await W('Home').getByRole('button', { name: 'Ausklappen' }).hover();
  await p.waitForTimeout(300);
  ok((await tip.textContent()) === 'Ausklappen', 'text follows state', await tip.textContent());
});
await step('dialog', async () => {
  await W('Stream').getByRole('button', { name: 'Widget einstellen' }).click();
  await p.waitForTimeout(200);
  ok(!(await tip.isVisible()), 'gone when dialog opens');
  await shows(d.getByRole('button', { name: 'Schließen' }), 'Schließen');
  ok(
    await tip.evaluate((e) => {
      const r = e.getBoundingClientRect();
      e.style.pointerEvents = 'auto';
      const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      e.style.pointerEvents = '';
      return t !== null && e.matches(':popover-open');
    }),
    'open above dialog',
  );
  await d.getByRole('button', { name: 'Schließen' }).click();
  await p.waitForTimeout(300);
});
await step('edit', async () => {
  const li = W('Stream').locator('li').first();
  await li.hover();
  await shows(li.locator('.edit'), '„YouTube“ bearbeiten');
});
ok((await p.locator('button[title]').count()) === 0, 'no system tooltips on buttons');
ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
