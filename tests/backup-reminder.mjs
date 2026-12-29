import { start, ok, step, settingsTab } from './helpers.mjs';

const { ctx, p, errors } = await start('backup-reminder', true);
const DAY = 86400000;
const bar = p.locator('#backup-reminder');
const dialog = p.locator('dialog[open]');
const wait = (ms = 300) => p.waitForTimeout(ms);
const stored = () => p.evaluate(async () => (await chrome.storage.local.get('backup')).backup);
/** Sets when things happened, in days before now, and reloads. */
const ago = async (times) => {
  const backup = Object.fromEntries(Object.entries(times).map(([key, days]) => [key, Date.now() - days * DAY]));
  await p.evaluate((x) => chrome.storage.local.set({ backup: x }), backup);
  await p.reload();
  await p.waitForSelector('.widget');
  await wait(500);
};
const settings = async () => {
  await p.getByRole('button', { name: 'Einstellungen', exact: true }).click();
  await settingsTab(p, 'Sicherung');
};
const remind = async (label) => {
  await settings();
  await dialog.getByLabel('An die Sicherung erinnern').selectOption({ label });
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await wait();
};

await step('when it shows', async () => {
  await wait();
  ok(await bar.count() === 0 && Math.abs((await stored()).since - Date.now()) < 20000, 'the count starts with the first page');
  await ago({ since: 40 });
  ok(await bar.count() === 0, 'nothing to lose, no reminder');
  await p.locator('.notes').fill('wichtig');
  await wait(900);
  await ago({ since: 29 });
  ok(await bar.count() === 0, 'not before 30 days');
  await ago({ since: 31 });
  ok((await bar.textContent()).includes('Noch keine Sicherung'), 'never exported');
  await ago({ since: 34, exported: 34 });
  ok((await bar.textContent()).includes('Letzte Sicherung: vor 34 Tagen'), 'says how long ago', await bar.textContent());
  const [a, b] = [await bar.boundingBox(), await p.locator('#board').boundingBox()];
  ok(a.x === b.x && a.y + a.height <= b.y, 'on the left above the board');
});

await step('postpone and turn off', async () => {
  await bar.getByRole('button', { name: 'In einer Woche erinnern' }).click();
  await wait();
  ok(await bar.count() === 0, 'gone');
  const { later, exported } = await stored();
  ok(Math.abs(later - Date.now() - 7 * DAY) < 20000 && exported, 'for a week');
  await ago({ since: 41, exported: 41, later: 0.1 });
  ok(await bar.isVisible(), 'back after that');
  await bar.getByRole('button', { name: 'In einer Woche erinnern' }).click();
  await p.locator('.toast').getByRole('button', { name: 'Nicht mehr erinnern' }).click();
  await wait();
  await ago({ since: 400 });
  ok(await bar.count() === 0, 'turned off');
  await settings();
  ok(await dialog.getByLabel('An die Sicherung erinnern').inputValue() === '0', 'the settings know');
  await p.keyboard.press('Escape');
  await wait();
  await remind('nach 90 Tagen ohne Export');
  ok(await bar.isVisible(), 'shows at once when turned on');
  await ago({ since: 80 });
  ok(await bar.count() === 0, 'other period');
  await remind('nach 14 Tagen ohne Export');
  ok(await bar.isVisible(), 'shorter one');
});

await step('export', async () => {
  const [download] = await Promise.all([p.waitForEvent('download'), bar.getByRole('button', { name: 'Exportieren' }).click()]);
  ok(/^cubbydeck-.*\.json$/.test(download.suggestedFilename()), 'saves a file');
  await wait();
  ok(await bar.count() === 0 && Math.abs((await stored()).exported - Date.now()) < 20000, 'done, starts again');
  await settings();
  ok(await dialog.getByText('Letzte Sicherung: heute').isVisible(), 'date in the settings');
  await p.keyboard.press('Escape');
  await wait();
  await ago({ since: 20, exported: 20 });
  await settings();
  ok(await dialog.getByText('Letzte Sicherung: vor 20 Tagen').isVisible(), 'older date');
  await Promise.all([p.waitForEvent('download'), dialog.getByRole('button', { name: 'Exportieren' }).click()]);
  await wait();
  ok(await dialog.getByText('Letzte Sicherung: heute').isVisible() && await bar.count() === 0, 'the settings count too');
  await p.keyboard.press('Escape');
  await wait();
});

await step('other tabs and narrow windows', async () => {
  await ago({ since: 50 });
  const other = await ctx.newPage();
  await other.goto('chrome://newtab/');
  await other.locator('#backup-reminder').waitFor();
  await Promise.all([other.waitForEvent('download'), other.locator('#backup-reminder').getByRole('button', { name: 'Exportieren' }).click()]);
  await wait();
  ok(await bar.count() === 0, 'gone in all tabs');
  await other.close();
  await ago({ since: 50 });
  await p.setViewportSize({ width: 420, height: 800 });
  await wait();
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits into a narrow window');
  const label = bar.locator('.label');
  ok(await label.evaluate((el) => el.scrollWidth <= el.clientWidth), 'with all of its text');
  const [outer, close] = [await bar.boundingBox(), await bar.locator('.icon-button').boundingBox()];
  ok(close.x + close.width <= outer.x + outer.width, 'and its button inside');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
