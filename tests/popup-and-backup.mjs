import { start, ok, step, server, colsOf, ICON, settingsTab } from './helpers.mjs';
import { readFileSync, writeFileSync } from 'fs';
const srv = await server();
const { ctx, p, id, errors } = await start('b');
const titles = () => p.evaluate(() => [...document.querySelectorAll('.widget h2')].map((w) => w.textContent));
const popup = async (url, title) => {
  const q = await ctx.newPage();
  await q.setViewportSize({ width: 320, height: 520 });
  await q.addInitScript(
    ([url, title]) => {
      if (globalThis.chrome?.tabs) chrome.tabs.query = async () => [{ url, title }];
    },
    [url, title],
  );
  await q.goto(`chrome-extension://${id}/popup.html`);
  await q.waitForSelector('form button');
  return q;
};
await step('popup existing', async () => {
  const q = await popup('http://127.0.0.1:8123/neu', 'Neue Seite');
  await q.getByRole('combobox', { name: /^Ordner/ }).selectOption({ label: 'Home' });
  ok(!(await q.getByText('als Widget anzeigen').isVisible()), 'no widget checkbox for board folder');
  await q.getByRole('button', { name: 'Speichern' }).click();
  ok(await q.getByText('Gespeichert in „Home“').isVisible(), 'popup saves');
  await p.waitForTimeout(300);
  ok((await p.getByText('Neue Seite').count()) === 1, 'appears live on open board');
  await q.close().catch(() => {});
});
await step('popup new folder', async () => {
  const q = await popup('http://127.0.0.1:8123/neu', 'Neue Seite 2');
  ok(await q.getByText('Schon gespeichert in „Home“').isVisible(), 'duplicate hint');
  await q.getByRole('combobox', { name: /^Ordner/ }).selectOption('new');
  await q.getByLabel('Name des neuen').fill('Rezepte');
  await q.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(500);
  ok((await titles()).includes('Rezepte'), 'new folder becomes widget live', JSON.stringify(await titles()));
  await q.close().catch(() => {});
});
const gear = () => p.getByRole('button', { name: 'Einstellungen' }).click();
const d = p.locator('dialog[open]');
let file;
await step('export', async () => {
  await p.locator('.notes').fill('wichtig');
  await p.waitForTimeout(500);
  await gear();
  await settingsTab(p, 'Sicherung');
  const [dl] = await Promise.all([p.waitForEvent('download'), d.getByRole('button', { name: 'Exportieren' }).click()]);
  await dl.saveAs('backup.json');
  file = JSON.parse(readFileSync('backup.json'));
  ok(
    Object.values(file.data).includes('wichtig') && Object.keys(file.folderPaths).length >= 4,
    'export has notes and paths',
  );
  await p.keyboard.press('Escape');
});
await step('settings', async () => {
  await gear();
  await d.getByLabel('Spalten').selectOption('2');
  await d.getByLabel('Farbschema').selectOption('dark');
  await settingsTab(p, 'Hintergrund');
  await d.getByLabel('Hintergrund der Seite').selectOption('image');
  await d.getByRole('button', { name: 'Speichern' }).click();
  ok(await d.getByText('Wähle eine Bilddatei aus').isVisible(), 'image required');
  await d.getByLabel('Bilddatei').setInputFiles(ICON);
  await d.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(700);
  ok((await colsOf(p)).length === 2, '2 columns');
  ok((await p.evaluate(() => document.body.style.backgroundImage)).startsWith('url("data:image/jpeg'), 'bg image');
  ok((await titles()).length === 8, 'no widget lost', JSON.stringify(await titles()));
});
await step('import', async () => {
  // simulate another profile: ids differ
  const s = JSON.stringify(file);
  const hid = Object.entries(file.folderPaths).find(([, v]) => v.at(-1) === 'Home')[0];
  const f2 = JSON.parse(s);
  for (const w of Object.values(f2.board.widgets)) if (w.config.folderId === hid) w.config.folderId = '9999';
  f2.folderPaths['9999'] = f2.folderPaths[hid];
  delete f2.folderPaths[hid];
  f2.board.widgets.evil = { id: 'evil', type: 'nope' };
  ok(f2.app === 'cubbydeck', 'backup carries the app name');
  const accepted = (app) =>
    p.evaluate(
      async (text) => {
        const { parseBackup } = await import(chrome.runtime.getURL('/lib/store.js'));
        return parseBackup(text) !== null;
      },
      JSON.stringify({ ...f2, app }),
    );
  ok((await accepted('cubbydeck')) && (await accepted('cubbytab')) && !(await accepted('other')), 'only own backups are accepted');
  f2.app = 'startboard'; // backups made before the extension was renamed
  writeFileSync('b2.json', JSON.stringify(f2));
  writeFileSync('bad.json', '{"a":1}');
  await p.locator('.note-view').click();
  await p.locator('.notes').fill('anders');
  await p.waitForTimeout(400);
  await gear();
  await d.locator('#import-file').setInputFiles('bad.json');
  await p.waitForTimeout(300);
  ok(await p.getByText('keine CubbyDeck-Sicherung').isVisible(), 'bad file refused');
  await gear();
  await d.locator('#import-file').setInputFiles('b2.json');
  await d.getByRole('button', { name: 'Board ersetzen' }).click();
  await p.waitForTimeout(700);
  ok((await colsOf(p)).length === 3, 'columns restored');
  ok((await p.locator('.notes').inputValue()) === 'wichtig', 'note restored');
  ok((await p.getByText('Router').count()) === 1, 'folder found by path');
  const keys = await p.evaluate(async () => Object.keys(await chrome.storage.local.get(null)));
  ok(!keys.includes('backgroundImage'), 'old image cleaned', keys.join());
  await p.reload();
  await p.waitForTimeout(500);
  ok((await p.locator('.notes').inputValue()) === 'wichtig' && (await titles()).length === 8, 'persisted');
});
await step('responsive', async () => {
  await p.setViewportSize({ width: 700, height: 900 });
  await p.waitForTimeout(200);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no overflow at 700');
});
await step('link', async () => {
  await p.locator('a', { hasText: 'Router' }).click();
  await p.waitForTimeout(400);
  ok(p.url().includes('/router'), 'link navigates', p.url());
});
await step('web search', async () => {
  await ctx.route(/google\./, (r) => r.fulfill({ contentType: 'text/html', body: '<title>Suche</title>' }));
  await p.goto('chrome://newtab/');
  await p.getByRole('searchbox').fill('hallo welt');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(1500);
  ok(/hallo/.test(p.url()), 'web search uses default engine', p.url());
});
ok(!errors.length, 'no console errors', JSON.stringify(errors));
await ctx.close();
srv?.close();
