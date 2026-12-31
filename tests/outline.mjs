import { start, ok, step, overlaps, settingsTab } from './helpers.mjs';

const { ctx, p, errors } = await start('outline');
const dialog = p.locator('dialog[open]');
const look = () => p.evaluate(() => {
  const { outlineStyle, boxShadow } = getComputedStyle(document.querySelector('.type-notes'));
  return `${document.body.dataset.surface}, outline ${outlineStyle === 'solid'}, shadow ${boxShadow !== 'none'}`;
});
const MICA = 'mica, outline true, shadow true';
const PAPER = 'paper, outline false, shadow true';

await step('follows the surface', async () => {
  ok(await look() === MICA, 'mica has an outline', await look());
  const sizes = () => p.locator('.widget').evaluateAll((all) => all.map((el) => [el, el.querySelector('.widget-body')]
    .map((x) => Object.values(x.getBoundingClientRect().toJSON()).join()).join('|')).join('\n'));
  const before = await sizes();
  await p.locator('#toolbar').getByRole('button', { name: 'Einstellungen' }).click();
  await settingsTab(p, 'Aussehen');
  const surface = dialog.getByRole('combobox', { name: /^Hintergrund der Widgets/ });
  ok((await surface.locator('option').evaluateAll((all) => all.map((o) => o.value))).join() === 'mica,paper', 'two surfaces');
  const cover = dialog.getByRole('slider', { name: /^Deckkraft/ });
  const tint = () => p.locator('.type-notes').evaluate((el) => getComputedStyle(el).backgroundImage);
  ok(await dialog.getByRole('checkbox').count() === 0 && await cover.inputValue() === '40', 'only the opacity to choose');
  const usual = await tint();
  await cover.fill('75');
  await p.waitForTimeout(200);
  ok(await dialog.getByText('75 %').isVisible() && await tint() !== usual, 'is previewed');
  await surface.selectOption('paper');
  ok(!(await cover.isVisible()), 'not for paper');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(300);
  ok(await look() === PAPER, 'paper has none', await look());
  ok(await sizes() === before && await overlaps(p) === 0, 'it changes neither size nor position');
  await p.reload();
  await p.waitForSelector('.widget');
  ok(await look() === PAPER, 'survives a reload');
});

await step('boards from before', async () => {
  for (const [settings, expected, cover] of [
    [{ surface: 'solid', opacity: 60 }, MICA, '100%'],
    [{ surface: 'acrylic', opacity: 75 }, MICA, '75%'],
    [{ surface: 'acrylic', opacity: undefined }, MICA, '60%'],
    [{ surface: 'smooth', opacity: 100, outline: false }, MICA, '100%'],
    [{ surface: 'smooth', opacity: 55 }, MICA, '55%'],
    [{ surface: 'mica', opacity: 100, outline: false }, MICA, '40%'],
    [{ surface: 'paper', outline: true }, PAPER, '40%'],
    [{ surface: undefined }, MICA, '40%'],
  ]) {
    await p.evaluate(async (change) => {
      const { board } = await chrome.storage.local.get('board');
      for (const key of ['cover', 'opacity', 'outline']) delete board.settings[key];
      Object.assign(board.settings, change);
      await chrome.storage.local.set({ board: { ...board, by: 'test' } });
    }, settings);
    await p.waitForTimeout(150);
    const now = [await look(), await p.evaluate(() => document.body.style.getPropertyValue('--cover'))];
    ok(now[0] === expected && now[1] === cover, `${settings.surface} ${settings.opacity ?? ''}`, now.join());
  }
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
