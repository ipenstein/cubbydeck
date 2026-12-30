import { start, ok, step, settingsTab, exportWith } from './helpers.mjs';
import { readFileSync, writeFileSync } from 'node:fs';

const { ctx, p, errors } = await start('locked-backup', true);
const SECRET = 'Blaue Möwe 7';
const top = p.locator('dialog[open]').last();
const wait = (ms = 300) => p.waitForTimeout(ms);
const settings = async () => {
  await p.getByRole('button', { name: 'Einstellungen', exact: true }).click();
  await settingsTab(p, 'Sicherung');
};
const button = p.locator('dialog.board-settings').getByRole('button', { name: 'Exportieren' });
const exportDialog = p.getByRole('dialog', { name: 'Board exportieren' });
const importDialog = p.getByRole('dialog', { name: 'Sicherung importieren?' });
const note = () => p.locator('.notes').inputValue();
const write = async (text) => {
  if (await p.locator('.note-view').isVisible()) await p.locator('.note-view').click();
  await p.locator('.notes').fill(text);
  await wait(900);
};
const choose = async (file) => {
  await settings();
  await top.locator('#import-file').setInputFiles(file);
  await wait();
};

await step('dialog', async () => {
  await write('streng geheim');
  await settings();
  await button.click();
  const protect = exportDialog.getByLabel('Mit Passwort schützen');
  const password = exportDialog.getByLabel('Passwort', { exact: true });
  ok(!await protect.isChecked() && !await password.isVisible(), 'no password at first');
  ok(await exportDialog.getByText('Ohne Passwort kann jeder').isVisible(), 'says that the file is readable');
  await protect.check();
  ok(await password.evaluate((el) => el === document.activeElement && el.type === 'password'), 'the password is next');
  ok(await exportDialog.getByText('Merke dir das Passwort').isVisible() && !await exportDialog.getByText('Ohne Passwort kann jeder').isVisible(), 'other hint');
  const submit = exportDialog.getByRole('button', { name: 'Exportieren' });
  const [length, same] = [exportDialog.locator('.field-status').first(), exportDialog.locator('.field-status').last()];
  const met = (el) => el.evaluate((x) => x.classList.contains('met') && x.querySelector('svg').getClientRects().length > 0);
  await password.fill('sieben7');
  ok((await length.textContent()) === 'mindestens 8 Zeichen' && !await met(length) && !await same.isVisible(), 'asks for 8 characters');
  await password.fill('achtacht');
  ok(await met(length) && !await same.isVisible(), 'check mark when it is long enough');
  const again = exportDialog.getByLabel('Passwort wiederholen');
  await again.fill('achtach');
  ok(!await same.isVisible(), 'no mark before both are the same');
  await again.fill('achtacht');
  ok(await same.isVisible() && await met(same), 'mark for the same password');
  await password.fill('achtachtx');
  ok(!await same.isVisible(), 'gone when they differ again');
  await p.evaluate(() => { document.documentElement.dataset.text = 'large'; });
  await p.setViewportSize({ width: 360, height: 800 });
  await again.fill('achtachtx');
  const apart = await exportDialog.locator('.field-checked').evaluateAll((all) => all.every((el) => {
    const range = document.createRange();
    range.selectNodeContents(el.querySelector('.field > span'));
    const [a, b, input] = [range, el.querySelector('.field-status'), el.querySelector('input')].map((x) => x.getBoundingClientRect());
    return a.right < b.left && b.bottom <= input.top;
  }));
  ok(apart, 'fits beside the label, even with large text in a narrow window');
  await p.evaluate(() => { document.documentElement.dataset.text = 'medium'; });
  await p.setViewportSize({ width: 1500, height: 900 });
  await password.fill('kurz');
  await submit.click();
  ok(await exportDialog.getByText('Das Passwort braucht mindestens 8 Zeichen').isVisible(), 'too short');
  await password.fill(SECRET);
  await exportDialog.getByLabel('Passwort wiederholen').fill('Blaue Möwe 8');
  await submit.click();
  ok(await exportDialog.getByText('sind verschieden').isVisible(), 'typing mistake');
  await exportDialog.getByRole('button', { name: 'Abbrechen' }).click();
  await wait();
  const { backup } = await p.evaluate(() => chrome.storage.local.get('backup'));
  ok(!backup?.exported && await p.locator('dialog.board-settings').isVisible(), 'cancelling exports nothing');
});

await step('protected file', async () => {
  const download = await exportWith(p, button, SECRET);
  ok(/^cubbydeck-[\d-]+-protected\.json$/.test(download.suggestedFilename()), 'name of the file', download.suggestedFilename());
  await download.saveAs('locked.json');
  const text = readFileSync('locked.json', 'utf8');
  const file = JSON.parse(text);
  ok(!/geheim|widgets|folderPaths|GitHub|Home/.test(text), 'nothing to read in it');
  ok(file.kdf.iterations >= 600000 && Buffer.from(file.kdf.salt, 'base64').length === 16 && Buffer.from(file.iv, 'base64').length === 12, 'parameters');
  const all = JSON.stringify(await p.evaluate(async () => [await chrome.storage.local.get(null), await chrome.storage.session.get(null), { ...localStorage }]));
  ok(!all.includes(SECRET), 'the password is not stored');
  const second = await exportWith(p, button, SECRET);
  await second.saveAs('second.json');
  const other = JSON.parse(readFileSync('second.json'));
  ok(other.kdf.salt !== file.kdf.salt && other.iv !== file.iv, 'new salt every time');
  await button.click();
  ok(await exportDialog.getByLabel('Mit Passwort schützen').isChecked(), 'remembers the choice');
  ok(await exportDialog.getByLabel('Passwort', { exact: true }).evaluate((el) => el === document.activeElement && !el.value), 'but not the password');
  await p.keyboard.press('Escape');
  await wait();
  await p.keyboard.press('Escape');
  await wait();
});

await step('import', async () => {
  await write('anders');
  await choose('locked.json');
  const password = importDialog.getByLabel('Passwort der Sicherung');
  const submit = importDialog.getByRole('button', { name: 'Board ersetzen' });
  await password.fill('falsches Passwort');
  await submit.click();
  await importDialog.getByText('Das Passwort stimmt nicht').waitFor();
  ok(await note() === 'anders', 'wrong password changes nothing');
  await password.fill(SECRET.normalize('NFD'));
  await p.keyboard.press('Enter');
  await importDialog.waitFor({ state: 'detached' });
  await wait(500);
  ok(await note() === 'streng geheim', 'right one restores the board');
  const { backup } = await p.evaluate(() => chrome.storage.local.get('backup'));
  ok(backup.protect === true, 'an import keeps the choice');
});

await step('damaged and prepared files', async () => {
  const file = JSON.parse(readFileSync('locked.json'));
  const bytes = Buffer.from(file.text, 'base64');
  bytes[40] ^= 1;
  writeFileSync('damaged.json', JSON.stringify({ ...file, text: bytes.toString('base64') }));
  await choose('damaged.json');
  await importDialog.getByLabel('Passwort der Sicherung').fill(SECRET);
  await importDialog.getByRole('button', { name: 'Board ersetzen' }).click();
  await importDialog.getByText('oder die Datei ist beschädigt').waitFor();
  ok(await note() === 'streng geheim', 'damaged file changes nothing');
  await p.keyboard.press('Escape');
  await wait();
  for (const [name, change] of [['endless.json', { kdf: { ...file.kdf, iterations: 4e9 } }], ['other.json', { app: 'other' }], ['newer.json', { encrypted: 2 }]]) {
    writeFileSync(name, JSON.stringify({ ...file, ...change }));
    await choose(name);
    ok(await importDialog.count() === 0 && await p.getByText('keine CubbyDeck-Sicherung').last().isVisible(), `refused: ${name}`);
  }
  const wrong = await p.evaluate(async (secret) => {
    const { lockText } = await import(chrome.runtime.getURL('/lib/locked-file.js'));
    return lockText('{"a":1}', secret);
  }, SECRET);
  writeFileSync('wrong.json', wrong);
  await choose('wrong.json');
  await importDialog.getByLabel('Passwort der Sicherung').fill(SECRET);
  await importDialog.getByRole('button', { name: 'Board ersetzen' }).click();
  await importDialog.getByText('keine CubbyDeck-Sicherung').waitFor();
  ok(await note() === 'streng geheim', 'content that is no backup changes nothing');
  await p.keyboard.press('Escape');
  await wait();
});

await step('large board and reminder', async () => {
  const image = `data:image/png;base64,${'A'.repeat(4000000)}`;
  await p.evaluate((x) => chrome.storage.local.set({ backgroundImage: x, backup: { since: Date.now() - 40 * 86400000, protect: true } }), image);
  await p.reload();
  await p.locator('#backup-reminder').waitFor();
  const begin = Date.now();
  const download = await exportWith(p, p.locator('#backup-reminder').getByRole('button', { name: 'Exportieren' }), SECRET);
  ok(Date.now() - begin < 4000, 'large images are no problem', String(Date.now() - begin));
  await download.saveAs('large.json');
  ok(readFileSync('large.json').length > 5000000, 'the image is in the file');
  await wait();
  ok(await p.locator('#backup-reminder').count() === 0 && await p.getByText('mit deinem Passwort geschützt').isVisible(), 'the reminder asks for the password, too');
  await p.evaluate(() => chrome.storage.local.remove('backgroundImage'));
  await choose('large.json');
  await importDialog.getByLabel('Passwort der Sicherung').fill(SECRET);
  await importDialog.getByRole('button', { name: 'Board ersetzen' }).click();
  await importDialog.waitFor({ state: 'detached' });
  ok(await p.evaluate(async () => (await chrome.storage.local.get('backgroundImage')).backgroundImage.length) === image.length, 'and comes back');
});

ok(!errors.filter((x) => !x.includes('ERR_')).length, 'no errors', JSON.stringify(errors));
await ctx.close();
