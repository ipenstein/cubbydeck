import { start, ok, step, overlaps, settingsTab } from './helpers.mjs';

const { ctx, p, errors } = await start('outline-shadow');
const dialog = p.locator('dialog');
const outline = dialog.getByLabel('Kontur um Widgets');
const shadow = dialog.getByLabel('Schatten unter Widgets');
const open = () => p.locator('#toolbar').getByRole('button', { name: 'Einstellungen' }).click().then(() => settingsTab(p, 'Widgets'));
const save = async () => {
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(300);
};
const look = () =>
  p.locator('.type-notes').evaluate((el) => {
    const { borderTopWidth, boxShadow } = getComputedStyle(el);
    return { outline: borderTopWidth === '1px', shadow: boxShadow !== 'none' };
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
    delete board.settings.shadow;
    await chrome.storage.local.set({ board: { ...board, by: 'test' } });
  });
  await p.waitForTimeout(200);
  ok(await is(true, true), 'an older board with mica keeps both', JSON.stringify(await look()));
});

await step('all combinations', async () => {
  for (const surface of ['solid', 'acrylic', 'mica']) {
    for (const [o, s] of [
      [false, false],
      [true, false],
      [false, true],
      [true, true],
    ]) {
      await open();
      await dialog.getByRole('combobox', { name: /^Hintergrund der Widgets/ }).selectOption(surface);
      await outline.setChecked(o);
      await shadow.setChecked(s);
      await save();
      ok((await is(o, s)) && (await overlaps(p)) === 0, `${surface}: outline ${o}, shadow ${s}`, JSON.stringify(await look()));
    }
  }
  await open();
  await outline.uncheck();
  await save();
  await p.reload();
  await p.waitForSelector('.widget');
  ok(await is(false, true), 'survives a reload');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
