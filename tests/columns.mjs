import { start, ok, step, colsOf, overlaps } from './helpers.mjs';
const { ctx, p, errors } = await start('c');
const d = p.locator('dialog[open]');
const cols = () => colsOf(p);
const size = async (w) => {
  await p.setViewportSize({ width: w, height: 1200 });
  await p.waitForTimeout(250);
  return cols();
};
const J = JSON.stringify;
const total = (c) => new Set(c.flat()).size === 7 && c.flat().length === 7;
await step('widths', async () => {
  const three = await cols();
  for (const [w, n] of [
    [2560, 6],
    [1707, 4],
    [1500, 3],
    [700, 1],
    [3840, 10],
  ]) {
    const c = await size(w);
    ok(c.length === n && total(c), `${w}px -> ${n}`, J(c));
  }
  ok(J(await size(1500)) === J(three), 'back to 3 unchanged');
  await size(2560);
  await p
    .locator('.widget', { hasText: 'Notiz' })
    .first()
    .locator('header')
    .dragTo(p.locator('#board'), { sourcePosition: { x: 80, y: 15 }, targetPosition: { x: 100, y: 500 } });
  await p.waitForTimeout(300);
  const six = await cols();
  ok(six[0].at(-1) === 'Notizen', 'drag at 6', J(six));
  ok(J(await size(1500)) === J(three), '3-col arrangement kept');
  ok(J(await size(2560)) === J(six), '6-col arrangement kept');
});
await step('remove/undo', async () => {
  const b = await cols();
  await p.locator('.type-notes').getByRole('button', { name: 'Widget entfernen' }).click();
  await p.waitForTimeout(200);
  await p.getByRole('button', { name: 'Rückgängig' }).click();
  await p.waitForTimeout(300);
  ok(J(await cols()) === J(b), 'undo same place');
});
await step('settings', async () => {
  const gear = () => p.getByRole('button', { name: 'Einstellungen' }).click();
  await gear();
  await d.getByLabel('Mindestbreite').fill('50');
  await d.getByRole('button', { name: 'Speichern' }).click();
  ok(await d.getByText('von 200 bis 1000').isVisible(), 'range message');
  await d.getByLabel('Mindestbreite').fill('500');
  await d.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(300);
  ok((await cols()).length === 4, '500px -> 4');
  await gear();
  await d.getByRole('combobox', { name: /^Spalten/ }).selectOption('10');
  ok(!(await d.getByLabel('Mindestbreite').isVisible()), 'width hidden');
  await d.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(300);
  const c = await cols();
  ok(c.length === 10 && total(c), 'fixed 10', J(c));
  ok((await size(1000)).length === 4, 'fixed, narrow window');
});
await step('migration', async () => {
  await p.setViewportSize({ width: 1500, height: 900 });
  await p.evaluate(async () => {
    const { board: b } = await chrome.storage.local.get('board');
    const ids = Object.keys(b.widgets);
    await chrome.storage.local.set({
      board: {
        settings: { columns: 3, theme: 'dark', background: 'default', backgroundColor: '#2f4a46' },
        widgets: b.widgets,
        columns: [ids.slice(0, 1), ids.slice(1, 3), ids.slice(3)],
        by: 'x',
      },
    });
  });
  await p.reload();
  await p.waitForTimeout(500);
  const c = await cols();
  ok(J(c.map((x) => x.length)) === '[1,2,4]', '1.0 board kept', J(c));
  ok((await size(2560)).length === 6, '1.0 board becomes automatic');
});
ok(!errors.length, 'no errors', J(errors));
await ctx.close();
