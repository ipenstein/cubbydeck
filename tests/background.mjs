import { start, ok, step, settingsTab } from './helpers.mjs';

const { ctx, p, errors } = await start('background');
const dialog = p.locator('dialog[open]');
const open = () => p.locator('#toolbar').getByRole('button', { name: 'Einstellungen' }).click().then(() => settingsTab(p, 'Hintergrund'));
const save = async () => {
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(300);
};
const kind = dialog.getByLabel('Hintergrund der Seite');
const gradient = dialog.getByLabel('Sanfter Farbverlauf');
const image = () => p.evaluate(() => getComputedStyle(document.body).backgroundImage);

await step('gradient', async () => {
  await open();
  ok(!(await gradient.isVisible()), 'only offered for a color');
  await kind.selectOption('color');
  ok((await gradient.isVisible()) && !(await gradient.isChecked()), 'off by default');
  await dialog.locator('[type=color]').fill('#336699');
  await save();
  ok((await image()) === 'none', 'plain color without it');
  await open();
  await gradient.check();
  await save();
  await p.reload();
  await p.waitForSelector('.widget');
  await p.waitForTimeout(200);
  ok((await image()).split('radial-gradient').length === 6, 'five patches after a reload', await image());
  const patches = [
    [80, 60],
    [1400, 40],
    [1300, 850],
  ];
  const colors = await Promise.all(
    patches.map(async ([x, y]) => (await p.screenshot({ clip: { x, y: y > 800 ? y : 5, width: 2, height: 2 } })).toString('base64')),
  );
  ok(new Set(colors).size === 3, 'different colors in the corners');
});

await step('suggested colors', async () => {
  const color = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await open();
  const presets = dialog.locator('.page-colors input');
  ok((await presets.count()) === 18 && (await dialog.locator('.page-colors input:checked').count()) === 0, 'none marked for an own color');
  ok((await presets.first().evaluate((el) => getComputedStyle(el).backgroundImage)).includes('radial-gradient'), 'show the gradient');
  await gradient.uncheck();
  ok((await presets.first().evaluate((el) => getComputedStyle(el).backgroundImage)) === 'none', 'or the plain color');
  await gradient.check();
  await dialog.getByRole('radio', { name: 'Pflaume' }).click();
  ok((await dialog.locator('[type=color]').inputValue()) === '#4b3a63', 'picker follows');
  await save();
  ok((await color()) === 'rgb(75, 58, 99)', 'applied', await color());
  await open();
  ok(await dialog.getByRole('radio', { name: 'Pflaume' }).isChecked(), 'marked when opened again');
  await dialog.locator('[type=color]').fill('#123456');
  ok((await dialog.locator('.page-colors input:checked').count()) === 0, 'not anymore after choosing another');
  await save();
  ok((await color()) === 'rgb(18, 52, 86)', 'own color applied', await color());
});

await step('switching', async () => {
  await open();
  await kind.selectOption('default');
  await save();
  const backs = [];
  for (const colorScheme of ['light', 'dark']) {
    await p.emulateMedia({ colorScheme });
    backs.push(await p.evaluate(() => getComputedStyle(document.body).backgroundColor));
    ok((await image()).split('radial-gradient').length === 6, `default background, ${colorScheme}: a gradient`, await image());
  }
  ok(backs.join() === 'rgb(188, 217, 214),rgb(23, 56, 61)', 'its colors follow the scheme', backs.join());
  await open();
  await kind.selectOption('color');
  ok(await gradient.isChecked(), 'choice is remembered');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
