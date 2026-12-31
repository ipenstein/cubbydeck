import { start, ok, step, settingsTab, ICON } from './helpers.mjs';

const { ctx, p, errors } = await start('settings');
const dialog = p.locator('dialog[open]');
const open = async (tab) => {
  await p.locator('#toolbar').getByRole('button', { name: 'Einstellungen' }).click();
  if (tab) await settingsTab(p, tab);
};
const press = async (name) => {
  await dialog.getByRole('button', { name, exact: true }).click();
  await p.waitForTimeout(300);
};
const look = () => p.evaluate(() => ({
  theme: document.documentElement.dataset.theme,
  accent: document.documentElement.style.getPropertyValue('--accent-fill'),
  surface: document.body.dataset.surface,
  mesh: document.body.classList.contains('mesh'),
  color: getComputedStyle(document.body).backgroundColor,
  image: getComputedStyle(document.body).backgroundImage.slice(0, 20),
  columns: document.querySelector('#board').dataset.columns,
}));
const stored = () => p.evaluate(async () => JSON.stringify((await chrome.storage.local.get('board')).board.settings));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

await step('tabs', async () => {
  await open();
  ok(await dialog.getByLabel('Farbschema').isVisible() && !(await dialog.getByText('Ein Import ersetzt').isVisible()), 'starts with the first');
  const heights = [];
  for (const name of ['Profile', 'Sicherung', 'Aussehen']) {
    await settingsTab(p, name);
    heights.push((await dialog.boundingBox()).height);
  }
  ok(new Set(heights).size === 1, 'the dialog keeps its height', heights.join());
  await p.keyboard.press('ArrowLeft');
  ok(await dialog.getByText('Ein Import ersetzt').isVisible(), 'arrow keys wrap around');
  await p.keyboard.press('Tab');
  ok((await p.evaluate(() => document.activeElement.textContent)) === 'Exportieren', 'tab key goes on to the panel');
  await press('Abbrechen');
});

await step('preview', async () => {
  const before = await look();
  const saved = await stored();
  await open();
  await dialog.getByLabel('Farbschema').selectOption('dark');
  await dialog.getByRole('combobox', { name: /^Spalten/ }).selectOption('2');
  await dialog.getByRole('radio', { name: 'Violett' }).check();
  await dialog.getByRole('combobox', { name: /^Hintergrund der Widgets/ }).selectOption('paper');
  await dialog.getByLabel('Hintergrund der Seite').selectOption('color');
  await dialog.getByLabel('Sanfter Farbverlauf').check();
  await dialog.locator('.page-colors').getByRole('radio', { name: 'Petrol' }).click();
  await p.waitForTimeout(300);
  const now = await look();
  ok(same(now, { theme: 'dark', accent: '#6e56cf', surface: 'paper', mesh: true, color: 'rgb(31, 111, 120)', image: 'radial-gradient(at 1', columns: '2' }), 'shown at once', JSON.stringify(now));
  ok((await stored()) === saved && (await p.evaluate(() => localStorage.getItem('theme'))) === 'system', 'but not stored');
  await press('Abbrechen');
  ok(same(await look(), before) && (await stored()) === saved, 'gone after cancelling', JSON.stringify(await look()));
  await open();
  ok(await dialog.getByRole('radio', { name: 'Automatisch' }).isChecked(), 'dialog starts with the stored values');
  await dialog.getByRole('radio', { name: 'Rot' }).check();
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  ok(same(await look(), before), 'gone after Escape');
});

await step('changes in another tab during the preview', async () => {
  await open();
  await dialog.getByRole('radio', { name: 'Rot' }).check();
  const other = await ctx.newPage();
  await other.goto('chrome://newtab/');
  await other.waitForSelector('.widget');
  await other.evaluate(async () => {
    const store = await import(chrome.runtime.getURL('/lib/store.js'));
    await store.update((s) => { Object.values(s.widgets).find((w) => w.type === 'notes').title = 'Umbenannt'; });
  });
  await p.waitForTimeout(400);
  ok((await look()).accent === '#d14146' && (await p.getByText('Umbenannt').count()) === 1, 'both are shown');
  ok((await other.evaluate(() => document.documentElement.style.getPropertyValue('--accent-fill'))) === '#12737a', 'the other tab shows no preview');
  await other.close();
  await press('Speichern');
  ok((await look()).accent === '#d14146' && (await stored()).includes('"accent":"red"') && (await p.getByText('Umbenannt').count()) === 1, 'saving keeps both');
});

await step('mistakes in another tab of the dialog', async () => {
  await open();
  await dialog.getByLabel('Mindestbreite').fill('5');
  await settingsTab(p, 'Sicherung');
  await press('Speichern');
  ok(await dialog.getByLabel('Mindestbreite').isVisible() && await dialog.getByText('von 200 bis 1000').isVisible(), 'shows the field');
  await dialog.getByLabel('Mindestbreite').fill('360');
  await dialog.getByLabel('Hintergrund der Seite').selectOption('image');
  await settingsTab(p, 'Profile');
  await press('Speichern');
  ok(await dialog.getByRole('button', { name: 'Bild auswählen', exact: true }).isVisible() && !await dialog.locator('.thumbnail').isVisible(), 'and the one for a missing picture');
});

await step('picture', async () => {
  await dialog.locator('input[type=file][accept="image/*"]').setInputFiles(ICON);
  await p.waitForTimeout(400);
  ok((await look()).image.startsWith('url("data:image'), 'shown before saving');
  ok(await dialog.getByRole('img', { name: 'Neues Hintergrundbild' }).isVisible() && await dialog.locator('.image-field').getByText('128.png').isVisible(), 'with its name');
  await press('Abbrechen');
  const kept = await p.evaluate(async () => (await chrome.storage.local.get('backgroundImage')).backgroundImage);
  ok((await look()).image.startsWith('radial-gradient') && kept === undefined, 'gone after cancelling');
  await open('Aussehen');
  await dialog.getByLabel('Hintergrund der Seite').selectOption('image');
  await dialog.locator('input[type=file][accept="image/*"]').setInputFiles(ICON);
  await press('Speichern');
  await p.reload();
  await p.waitForSelector('.widget');
  await p.waitForTimeout(300);
  ok((await look()).image.startsWith('url("data:image'), 'stays after saving');
  await open('Aussehen');
  ok(await dialog.getByRole('img', { name: 'Aktuelles Hintergrundbild' }).isVisible() && await dialog.getByRole('button', { name: 'Anderes Bild auswählen' }).isVisible(), 'the settings show it');
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), dialog.getByRole('button', { name: 'Anderes Bild auswählen' }).click()]);
  ok(!chooser.isMultiple(), 'the button asks for a file');
  await press('Abbrechen');
});

await step('version', async () => {
  await open('Aussehen');
  const version = await p.evaluate(() => chrome.runtime.getManifest().version);
  ok(await dialog.locator('footer small').textContent() === `Version ${version}`, 'shown at the bottom');
  await press('Abbrechen');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
