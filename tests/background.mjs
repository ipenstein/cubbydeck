import { start, ok, step } from './helpers.mjs';

const { ctx, p, errors } = await start('background');
const dialog = p.locator('dialog');
const open = () => p.locator('#toolbar').getByRole('button', { name: 'Einstellungen' }).click();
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

await step('switching', async () => {
  await open();
  await kind.selectOption('default');
  await save();
  ok((await image()) === 'none', 'gone with the default background');
  await open();
  await kind.selectOption('color');
  ok(await gradient.isChecked(), 'choice is remembered');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
