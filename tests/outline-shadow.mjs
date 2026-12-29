import { start, ok, step, overlaps, settingsTab } from './helpers.mjs';

const { ctx, p, errors } = await start('outline-shadow');
const dialog = p.locator('dialog[open]');
const outline = dialog.getByLabel('Kontur um Widgets');
const open = () => p.locator('#toolbar').getByRole('button', { name: 'Einstellungen' }).click().then(() => settingsTab(p, 'Widgets'));
const save = async () => {
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(300);
};
const look = () =>
  p.locator('.type-notes').evaluate((el) => {
    const { outlineStyle, boxShadow } = getComputedStyle(el);
    return { outline: outlineStyle === 'solid', shadow: boxShadow !== 'none' };
  });
const is = async (o, s) => {
  const now = await look();
  return now.outline === o && now.shadow === s;
};

await step('defaults', async () => {
  ok(await is(false, true), 'solid: shadow only', JSON.stringify(await look()));
  await p.evaluate(async () => {
    const { board } = await chrome.storage.local.get('board');
    board.settings.surface = 'mica';
    delete board.settings.outline;
    board.settings.shadow = false; // could be turned off up to version 1.21
    await chrome.storage.local.set({ board: { ...board, by: 'test' } });
  });
  await p.waitForTimeout(200);
  ok(await is(true, true), 'an older board with mica keeps the outline, the shadow is always there', JSON.stringify(await look()));
});

await step('all surfaces', async () => {
  const sizes = () => p.locator('.widget').evaluateAll((all) => all.map((el) => [el, el.querySelector('.widget-body')]
    .map((x) => Object.values(x.getBoundingClientRect().toJSON()).join()).join('|')).join('\n'));
  const before = await sizes();
  for (const surface of ['smooth', 'mica', 'paper']) {
    for (const o of [false, true]) {
      await open();
      await dialog.getByRole('combobox', { name: /^Hintergrund der Widgets/ }).selectOption(surface);
      await outline.setChecked(o);
      await save();
      ok((await is(o, true)) && (await overlaps(p)) === 0, `${surface}: outline ${o}, with shadow`, JSON.stringify(await look()));
    }
  }
  ok((await is(true, true)) && (await sizes()) === before, 'the outline changes neither size nor position');
  await open();
  ok((await dialog.getByLabel(/Schatten/).count()) === 0, 'no switch for the shadow');
  await outline.uncheck();
  await save();
  await p.reload();
  await p.waitForSelector('.widget');
  ok(await is(false, true), 'survives a reload');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
