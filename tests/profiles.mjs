import { start, ok, step, contents, settingsTab, ICON } from './helpers.mjs';
import { readFileSync, writeFileSync } from 'node:fs';

const { ctx, p, errors } = await start('profiles');
const dialog = p.locator('dialog[open]');
const top = dialog.last();
const pill = p.locator('#profile-button');
const wait = (page = p) => page.waitForTimeout(350);
const titles = (page = p) => page.evaluate(() => [...document.querySelectorAll('.widget h2')].map((x) => x.textContent).sort());
const note = (page = p) => page.locator('.notes').inputValue();
const stored = (key) => p.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key);
const sorted = (x) => (x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : Array.isArray(x) ? x.map(sorted) : x);
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const open = async (tab) => {
  await p.locator('#toolbar').getByRole('button', { name: 'Einstellungen' }).click();
  await settingsTab(p, tab);
};
const press = async (name) => {
  await top.getByRole('button', { name, exact: true }).click();
  await wait();
};
const write = async (text) => {
  if (await p.locator('.note-view').isVisible()) await p.locator('.note-view').click();
  await p.locator('.notes').fill(text);
  await p.waitForTimeout(500);
  await p.keyboard.press('Escape');
};
const create = async (name, empty, icon) => {
  await open('Profile');
  await press('Neues Profil');
  await top.getByLabel('Name').fill(name);
  if (icon) await top.getByLabel(icon).check();
  if (empty) await top.getByLabel('Board').selectOption('empty');
  await press('Anlegen');
};
const change = async (name) => {
  await pill.click();
  await p.locator('#profile-menu').getByRole('button', { name }).click();
  await wait();
};
const add = async (name) => {
  await p.getByRole('button', { name: 'Widget hinzufügen' }).click();
  await p.locator('#add-menu').getByRole('button', { name, exact: true }).click();
  await wait();
};
const before = await titles();

await step('board of version 1.20', async () => {
  await write('Standardnotiz');
  for (const name of ['Einklappen', 'Ausklappen']) { // so that the board is stored in its current shape
    await p.locator('.type-notes').hover();
    await p.locator('.type-notes').getByRole('button', { name }).click();
    await wait();
  }
  const old = await p.evaluate(async () => {
    const { board } = await chrome.storage.local.get('board');
    const { profiles: [{ layouts, base }], ...rest } = board;
    const value = { ...rest, layouts, base, by: 'old' };
    await chrome.storage.local.remove('activeProfileId');
    await chrome.storage.local.set({ board: value });
    return value;
  });
  await p.reload();
  await p.waitForSelector('.widget');
  await wait();
  const board = await stored('board');
  ok(board.profiles.length === 1 && !board.layouts && same(board.profiles[0].layouts, old.layouts), 'becomes one profile with the same arrangement');
  ok(same(board.widgets, old.widgets) && same(board.settings, old.settings), 'widgets and settings stay');
  ok(same(await stored('boardBefore'), old), 'the old one is kept');
  ok(same(await titles(), before) && (await note()) === 'Standardnotiz', 'nothing is lost');
  ok(!(await pill.isVisible()), 'no switcher with a single profile');
});

await step('copy', async () => {
  await add('Medikamente');
  await p.locator('.type-medication').getByRole('button', { name: 'Einverstanden' }).click();
  await wait();
  await open('Profile');
  ok(!(await dialog.getByLabel('Eigenes Aussehen').isVisible()), 'own appearance needs a second profile');
  ok((await dialog.getByRole('button', { name: /Profil löschen/ }).count()) === 0, 'the last profile can not be deleted');
  ok(await dialog.locator('.dialog-body').evaluate((el) => el.scrollWidth <= el.clientWidth), 'everything fits into the dialog');
  await press('Neues Profil');
  await press('Anlegen');
  ok(await top.getByText('Gib einen Namen ein').isVisible(), 'needs a name');
  await top.getByLabel('Name').fill('Arbeit <b>x</b>');
  await top.getByLabel('Aktentasche').check();
  await press('Anlegen');
  ok((await dialog.count()) === 0 && (await pill.textContent()) === 'Arbeit <b>x</b>', 'shows the new profile, its name as text');
  ok(same(await titles(), [...before, 'Medikamente'].sort()) && (await note()) === 'Standardnotiz', 'with all widgets and contents');
  const { widgets, profiles } = await stored('board');
  const ids = profiles.map((x) => Object.values(x.layouts)[0].map((o) => o.id));
  const common = ids[0].filter((id) => ids[1].includes(id));
  ok(common.length === 1 && widgets[common[0]].type === 'medication', 'only medication is shared');
  await write('Arbeitsnotiz');
  await change('Standard');
  ok((await note()) === 'Standardnotiz', 'notes are separate');
  const raw = JSON.stringify(await p.evaluate(() => chrome.storage.local.get(null)));
  ok(!/Standardnotiz|Arbeitsnotiz/.test(raw), 'copies are encrypted as well');
});

await step('switching', async () => {
  const kept = await p.evaluate(() => { window.stays = document.querySelector('.type-medication'); return true; });
  await p.keyboard.press('Alt+Digit2');
  await wait();
  ok(kept && (await note()) === 'Arbeitsnotiz', 'Alt+2');
  ok(await p.evaluate(() => window.stays === document.querySelector('.type-medication')), 'without a reload, shared widgets stay');
  await p.keyboard.press('Alt+Digit9');
  await wait();
  ok((await note()) === 'Arbeitsnotiz', 'a number without a profile does nothing');
  await p.locator('.note-view').click();
  await p.locator('.notes').fill('schnell getippt');
  await p.keyboard.press('Alt+Digit1');
  await wait();
  ok((await note()) === 'Standardnotiz', 'also while writing');
  await p.keyboard.press('Alt+Digit2');
  await wait();
  ok((await note()) === 'schnell getippt', 'what was just typed is saved');
  await open('Allgemein');
  await p.keyboard.press('Alt+Digit1');
  await wait();
  ok((await note()) === 'schnell getippt', 'not behind a dialog');
  await press('Abbrechen');
  const box = await pill.boundingBox();
  const next = await p.locator('#toolbar').getByRole('button', { name: 'Widget hinzufügen' }).boundingBox();
  ok(box.x + box.width < next.x && Math.abs(box.height - next.height) < 1, 'the switcher is left of the button for widgets');
});

await step('tabs', async () => {
  const q = await ctx.newPage();
  await q.goto('chrome://newtab/');
  await q.waitForSelector('.widget');
  await wait(q);
  ok((await note(q)) === 'schnell getippt', 'new tabs open with the latest profile');
  await change('Standard');
  await wait(q);
  ok((await note(q)) === 'schnell getippt' && (await note()) === 'Standardnotiz', 'open tabs keep theirs');
  // Both change something, neither may undo the other.
  await q.locator('.type-clock').hover();
  await q.locator('.type-clock').getByRole('button', { name: 'Einklappen' }).click();
  await wait();
  await p.locator('.type-search').hover();
  await p.locator('.type-search').getByRole('button', { name: 'Einklappen' }).click();
  await wait();
  const { widgets } = await stored('board');
  ok(Object.values(widgets).filter((w) => w.collapsed).length === 2, 'changes in both are kept');
  await p.locator('.type-search').getByRole('button', { name: 'Ausklappen' }).click();
  await q.close();
});

await step('empty profile and shared contents', async () => {
  await create('Leer', true, 'Stern');
  ok((await titles()).length === 0 && (await p.locator('body.is-empty').count()) === 1, 'starts empty');
  await add('Medikamente');
  ok(await dialog.getByText('schon in einem anderen Profil').isVisible(), 'offers the existing medication');
  ok((await dialog.locator('select option').first().textContent()).includes('Standard, Arbeit'), 'and says where it is');
  await press('Hinzufügen');
  ok(!(await p.locator('.type-medication').getByText('Darf CubbyDeck').isVisible()), 'with its contents');
  await add('Medikamente');
  ok(await p.locator('.type-medication').nth(1).getByText('Darf CubbyDeck').isVisible(), 'a second one is new');
  const keys = Object.keys(await contents(p)).length;
  await p.locator('.type-medication').first().getByRole('button', { name: 'Widget entfernen' }).click();
  await wait();
  ok((await dialog.count()) === 0 && await p.getByText('aus diesem Profil entfernt').isVisible(), 'removing a shared one needs no warning');
  ok(Object.keys(await contents(p)).length === keys, 'its contents stay');
  await p.keyboard.press('Alt+Digit1');
  await wait();
  await p.getByRole('button', { name: 'Rückgängig' }).last().click();
  await wait();
  ok((await p.locator('.type-medication').count()) === 1, 'undo does not touch another profile');
  await change('Leer');
  ok((await p.locator('.type-medication').count()) === 2, 'but the one it was removed from');
});

const page = () => p.evaluate(() => ({
  theme: document.documentElement.dataset.theme,
  color: document.body.style.backgroundColor,
  image: document.body.style.backgroundImage.length,
  surface: document.body.dataset.surface,
}));
await step('own appearance', async () => {
  const shared = await page();
  await open('Profile');
  await dialog.getByLabel('Eigenes Aussehen').check();
  await settingsTab(p, 'Hintergrund');
  ok(await dialog.getByLabel('Hintergrund', { exact: true }).getByText('Gilt nur für das Profil „Leer“').isVisible(), 'says what the settings apply to');
  await dialog.getByLabel('Hintergrund der Seite').selectOption('image');
  await dialog.getByLabel('Bilddatei').setInputFiles(ICON);
  await settingsTab(p, 'Allgemein');
  await dialog.getByLabel('Farbschema').selectOption('dark');
  await press('Speichern');
  const own = await page();
  ok(own.theme === 'dark' && own.image > 100, 'applies to this profile');
  await change('Standard');
  ok(same(await page(), shared), 'and not to the others');
  await open('Widgets');
  await dialog.getByLabel('Hintergrund der Widgets').selectOption('paper');
  await press('Speichern');
  await change('Leer');
  ok(same(await page(), own), 'changes for the others do not reach it');
  await change('Arbeit');
  ok((await page()).surface === 'paper', 'but all without their own');
  await change('Leer');
  await open('Profile');
  await dialog.getByLabel('Eigenes Aussehen').uncheck();
  await wait();
  ok((await page()).surface === 'paper' && (await page()).image === 0, 'turning it off is previewed');
  await press('Abbrechen');
  ok(same(await page(), own), 'and undone by cancelling');
});

let backup;
await step('backup', async () => {
  await open('Sicherung');
  const [download] = await Promise.all([p.waitForEvent('download'), dialog.getByRole('button', { name: 'Exportieren' }).click()]);
  await download.saveAs('profiles.json');
  await press('Abbrechen');
  backup = JSON.parse(readFileSync('profiles.json'));
  ok(backup.version === 2 && backup.board.profiles.length === 3 && Object.keys(backup.profileImages).length === 1, 'has all profiles and their images');
  ok(backup.board.profiles.find((x) => x.id === backup.activeProfileId).name === 'Leer', 'and the one shown');
  ok(!('boardBefore' in backup), 'but not the board from before');
});

await step('delete', async () => {
  const count = Object.keys(await contents(p)).length;
  await change('Arbeit');
  await open('Profile');
  await press('Profil bearbeiten: Arbeit <b>x</b>');
  await top.getByLabel('Name').fill('Büro');
  await press('Speichern');
  ok((await dialog.locator('.profiles').textContent()).includes('Büro') && (await pill.textContent()) === 'Büro', 'renamed');
  await press('Profil löschen: Büro');
  await press('Löschen');
  ok((await dialog.count()) === 0 && (await pill.textContent()) === 'Leer', 'shows the next profile');
  ok(Object.keys(await contents(p)).length === count - 1, 'its note is gone, medication is not');
  await p.getByRole('button', { name: 'Rückgängig' }).last().click();
  await wait();
  ok((await pill.textContent()) === 'Büro' && (await note()) === 'schnell getippt', 'undo brings it back with its note');
  for (const name of ['Büro', 'Leer']) {
    await open('Profile');
    await press(`Profil löschen: ${name}`);
    await press('Löschen');
    await press('Abbrechen').catch(() => {});
  }
  ok(!(await pill.isVisible()) && (await note()) === 'Standardnotiz', 'back to a single profile without a switcher');
  const keys = Object.keys(await p.evaluate(() => chrome.storage.local.get(null)));
  ok(!keys.some((k) => k.startsWith('backgroundImage:')), 'no image is left behind');
});

const load = async (file) => {
  await open('Sicherung');
  await dialog.locator('#import-file').setInputFiles(file);
  await press('Board ersetzen');
  await p.waitForTimeout(400);
};
await step('import', async () => {
  await load('profiles.json');
  ok((await pill.textContent()) === 'Leer' && (await page()).theme === 'dark' && (await page()).image > 100, 'restores the profile shown with its look');
  await change('Arbeit');
  ok((await note()) === 'schnell getippt', 'and the contents of the others');
  // Backup of version 1.20
  const { profiles: [{ layouts, base }], ...board } = backup.board;
  const widgets = Object.fromEntries(layouts[base].map((o) => [o.id, board.widgets[o.id]]));
  writeFileSync('old.json', JSON.stringify({ app: 'cubbytab', version: 1, board: { ...board, widgets, layouts, base }, data: backup.data, folderPaths: backup.folderPaths }));
  await load('old.json');
  ok(!(await pill.isVisible()) && (await note()) === 'Standardnotiz' && same(await titles(), [...before, 'Medikamente'].sort()), 'an old backup becomes one profile');
  ok(!(await p.evaluate(() => chrome.storage.local.get(null).then((all) => Object.keys(all).some((k) => k.startsWith('backgroundImage'))))), 'without images of the former ones');
  await p.reload();
  await p.waitForSelector('.widget');
  await wait();
  ok((await note()) === 'Standardnotiz', 'also after a reload');
});

await step('broken data', async () => {
  const result = await p.evaluate(async () => {
    const { normalize } = await import(chrome.runtime.getURL('/lib/board.js'));
    const clock = { id: 'c', type: 'clock' };
    const board = normalize({ widgets: { c: clock }, profiles: [{ id: 'a', name: 5, icon: 'nope', layouts: { x: 1 } }, { id: 'a' }, { id: '../b' }, null] });
    return [board.profiles.length, board.profiles[0].name, board.profiles[0].icon, Object.values(board.profiles[0].layouts)[0].map((o) => o.id)];
  });
  ok(same(result, [1, '', 'layers', ['c']]), 'is repaired, no widget gets lost', JSON.stringify(result));
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
