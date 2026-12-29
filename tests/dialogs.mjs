import { start, ok, step } from './helpers.mjs';

/* Dialogs fade, and the page doesn't flash up when one follows another */
const { ctx, p, errors } = await start('dialogs');
const li = p.locator('.view-tiles li', { hasText: 'Home' });
const openEdit = async () => { await li.hover(); await li.locator('.edit').click(); await p.waitForTimeout(300); };

/** Clicks a button of the dialog and records how dark the page is behind all dialogs, frame by frame. */
const watch = (name, time) => p.evaluate(([label, ms]) => new Promise((resolve) => {
  const seen = [];
  const from = performance.now();
  const look = () => {
    const light = [...document.querySelectorAll('dialog')].reduce((rest, d) => {
      const s = getComputedStyle(d, '::backdrop');
      return rest * (s.display === 'none' ? 1 : 1 - 0.45 * Number(s.opacity));
    }, 1);
    seen.push(Math.round((1 - light) * 100) / 100);
    if (performance.now() - from < ms) requestAnimationFrame(look);
    else resolve(seen);
  };
  [...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent === label).click();
  look();
}), [name, time]);

await step('one after the other', async () => {
  await openEdit();
  const seen = await watch('Löschen', 500);
  ok(Math.min(...seen) > 0.25, 'stays dark in between', JSON.stringify(seen));
  ok(Math.max(...seen) < 0.5, 'and gets no darker', JSON.stringify(seen));
  ok(await p.locator('dialog').count() === 1, 'the first one is gone');
});
await step('close', async () => {
  const seen = await watch('Abbrechen', 400);
  ok(seen.some((x) => x > 0.05 && x < 0.4) && seen.at(-1) === 0, 'fades out', JSON.stringify(seen));
  ok(await p.locator('dialog').count() === 0, 'and is removed');
});
await step('page usable at once', async () => {
  await openEdit();
  await p.evaluate(() => document.querySelector('dialog[open]').close());
  const under = await p.evaluate(() => {
    const box = document.querySelector('.type-clock').getBoundingClientRect();
    return Boolean(document.elementFromPoint(box.left + 30, box.top + 30).closest('.type-clock'));
  });
  ok(under, 'clicks reach the board while it fades');
  await p.waitForTimeout(300);
});
ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
