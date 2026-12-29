import { start, ok, step, contents, overlaps } from './helpers.mjs';

const { ctx, p, errors } = await start('snippets', true, { permissions: ['clipboard-read', 'clipboard-write'] });
const d = p.locator('dialog[open]');
const w = p.locator('.type-snippets');
const btn = (l, name) => l.getByRole('button', { name, exact: true });
const stored = async () => Object.values(await contents(p)).find((x) => x?.snippets).snippets;
const clipboard = () => p.evaluate(() => navigator.clipboard.readText());
const pause = () => p.waitForTimeout(250);
const titles = () => w.locator('.label').allTextContents();
const add = async (title, text, hide) => {
  await btn(w.locator('header'), 'Textbaustein hinzufügen').click();
  await d.getByLabel('Titel').fill(title);
  await d.getByLabel('Text', { exact: true }).fill(text);
  if (hide) await d.getByLabel('Text auf dem Board verbergen').check();
  await btn(d, 'Hinzufügen').click();
  await pause();
};
const MAIL = '  Hallo,\n\nvielen Dank für die Nachricht <b>&amp;</b>.\n\tViele Grüße\n';

await step('add', async () => {
  await btn(p, 'Widget hinzufügen').click();
  await p.locator('#add-menu').getByRole('button', { name: 'Textbausteine', exact: true }).click();
  await p.waitForTimeout(400);
  ok(await w.getByText('Noch keine Textbausteine').isVisible() && !(await w.getByRole('searchbox').isVisible()), 'empty state');
  await btn(w.locator('.empty'), 'Textbaustein hinzufügen').click();
  await btn(d, 'Hinzufügen').click();
  ok(await d.getByText('Gib einen Text ein').isVisible(), 'text required');
  await d.getByLabel('Text', { exact: true }).fill('geheim');
  await d.getByLabel('Text auf dem Board verbergen').check();
  await btn(d, 'Hinzufügen').click();
  ok(await d.getByText('Gib einen Titel ein').isVisible(), 'hidden text needs a title');
  await d.getByLabel('Titel').fill('Kundennummer');
  await d.getByLabel('Text', { exact: true }).press('Control+Enter');
  await pause();
  await add('Antwort', MAIL);
  await add('', 'git status -sb\nzweite Zeile');
  ok((await titles()).join() === 'Antwort,git status -sb,Kundennummer', 'sorted, first line as title', (await titles()).join());
  ok(!(await w.innerHTML()).includes('geheim'), 'hidden text is not on the board');
  ok(!JSON.stringify(await p.evaluate(() => chrome.storage.local.get(null))).includes('geheim'), 'stored encrypted');
});

await step('copy', async () => {
  await btn(w, 'Antwort kopieren').click();
  ok((await clipboard()) === MAIL, 'exactly as entered', JSON.stringify(await clipboard()));
  ok(await p.locator('.toasts').getByText('„Antwort“ kopiert').isVisible(), 'says so');
  await btn(w, 'Kundennummer kopieren').focus();
  await p.keyboard.press('Enter');
  await pause();
  ok((await clipboard()) === 'geheim', 'hidden text by keyboard');
});

await step('edit and delete', async () => {
  await w.locator('li', { hasText: 'Antwort' }).hover();
  await btn(w, '„Antwort“ bearbeiten').click();
  ok((await d.getByLabel('Text', { exact: true }).inputValue()) === MAIL, 'form shows the text');
  await d.getByLabel('Titel').fill('Zusage');
  await btn(d, 'Speichern').click();
  await pause();
  ok((await titles()).at(-1) === 'Zusage' && (await stored()).length === 3, 'renamed and sorted');
  await w.locator('li', { hasText: 'Zusage' }).hover();
  await btn(w, '„Zusage“ bearbeiten').click();
  await btn(d, 'Löschen').click();
  await pause();
  ok((await stored()).length === 2, 'deleted');
  await btn(p.locator('.toasts'), 'Rückgängig').click();
  await pause();
  ok((await stored()).find((x) => x.title === 'Zusage')?.text === MAIL, 'undo');
});

await step('search', async () => {
  for (let i = 1; i <= 4; i++) await add(`Vorlage ${i}`, `Inhalt Nummer ${i}`);
  const search = w.getByRole('searchbox');
  ok(await search.isVisible(), 'appears with seven snippets');
  await search.fill('nummer 3');
  ok((await titles()).join() === 'Vorlage 3', 'finds words of the text', (await titles()).join());
  await search.press('Enter');
  await pause();
  ok((await clipboard()) === 'Inhalt Nummer 3', 'enter copies the first hit');
  await search.fill('geheim');
  ok(await w.getByText('Nichts gefunden').isVisible(), 'hidden texts are not searched');
  await search.fill('');
  ok((await titles()).length === 7, 'all again');
});

await step('other tab, reload, widths', async () => {
  const other = await ctx.newPage();
  await other.goto('chrome://newtab/');
  await other.waitForTimeout(500);
  ok((await other.locator('.type-snippets .label').count()) === 7, 'other tab shows them');
  await other.close();
  await add('Lang', 'Ein sehr langer Text ohne Ende '.repeat(20));
  for (const width of [340, 1100]) {
    await p.setViewportSize({ width, height: 900 });
    await p.waitForTimeout(400);
    const fits = await w.evaluate((el) => [...el.querySelectorAll('.widget-body *')].every((x) => x.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1));
    ok(fits && !(await overlaps(p)), `fits at ${width}`);
  }
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
