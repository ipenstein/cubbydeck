import { start, ok, step, overlaps, contents, settingsTab, exportWith } from './helpers.mjs';
import { readFileSync } from 'fs';
const { ctx, p, errors } = await start('h');
const d = p.locator('dialog[open]');
const w = p.locator('.type-medication');
const at = async (t) => {
  await p.clock.setFixedTime(new Date(t));
  await p.reload();
  await p.waitForTimeout(500);
};
const btn = (l, n, exact = true) => l.getByRole('button', { name: n, exact });
const save = async (n = 'Hinzufügen') => {
  await btn(d, n).click();
  await p.waitForTimeout(250);
};
const store = async () => Object.values(await contents(p)).find((x) => x?.meds);
const stock = async (n) => (await store()).meds.find((m) => m.name === n).stock;
await at('2026-12-26T08:05:00');
await step('add widget', async () => {
  await btn(p, 'Widget hinzufügen').click();
  await p.locator('#add-menu').getByRole('button', { name: 'Medikamente', exact: true }).click();
  await p.waitForTimeout(400);
  ok(await w.getByText('Darf CubbyDeck').isVisible() && (await btn(w, 'Medikament hinzufügen').count()) === 0, 'asks for consent first');
  await btn(w, 'Einverstanden').click();
  await p.waitForTimeout(250);
  ok(await w.getByText('Noch keine Medikamente').isVisible(), 'empty state');
  await p.reload();
  await p.waitForTimeout(400);
  ok(await w.getByText('Noch keine Medikamente').isVisible(), 'asks only once');
});
await step('times', async () => {
  await btn(w, 'Einnahmezeiten').click();
  await btn(d, 'Zeit hinzufügen').click();
  await save('Speichern');
  ok(await d.getByText('für jede Einnahmezeit').isVisible(), 'time required');
  const r = d.locator('.times > div').last();
  await r.locator('[type=time]').fill('07:30');
  await r.locator('[type=text]').fill('Nüchtern');
  await save('Speichern');
  ok((await store()).times[0].label === 'Nüchtern', 'sorted by time');
});
const dose = (t, v) => d.locator('.doses label', { hasText: t }).locator('input').fill(v);
await step('add daily', async () => {
  await btn(w.locator('header'), 'Medikament hinzufügen').click();
  await save();
  ok(await d.getByText('Gib einen Namen ein').isVisible(), 'name required');
  await d.getByLabel('Name').fill('Präparat A');
  await save();
  ok(await d.getByText('mindestens eine Einnahmezeit').isVisible(), 'dose required');
  await dose('Nüchtern', '1');
  await d.getByLabel('Aktueller Bestand').fill('abc');
  await save();
  ok(await d.getByText('Ungültiger Wert').isVisible(), 'bad number');
  await d.getByLabel('Aktueller Bestand').fill('10');
  await d.getByLabel('Packungsgröße').fill('100');
  await save();
  ok(
    await w.locator('.notice.low').getByText('reicht bis 4.1.2027').isVisible(),
    'warning with date',
    await w.textContent(),
  );
});
await step('others', async () => {
  await btn(w.locator('header'), 'Medikament hinzufügen').click();
  await d.getByLabel('Name').fill('Präparat B mit einem wirklich ziemlich langen Namen forte retard 1000');
  await dose('Morgens', '½');
  await dose('Abends', '1');
  await d.getByLabel('Aktueller Bestand').fill('200');
  await save();
  await btn(w.locator('header'), 'Medikament hinzufügen').click();
  await d.getByLabel('Name').fill('Wochenspritze');
  await d.getByRole('combobox', { name: /^Einheit/ }).selectOption('injection');
  await d.getByRole('combobox', { name: /^Rhythmus/ }).selectOption('weekdays');
  await dose('Morgens', '1');
  await d.getByLabel('Aktueller Bestand').fill('4');
  await save();
  ok(await d.getByText('mindestens einen Wochentag').isVisible(), 'weekday required');
  await d.getByLabel('Mo', { exact: true }).check();
  await save();
  await btn(w.locator('header'), 'Medikament hinzufügen').click();
  await d.getByLabel('Name').fill('Nasenspray');
  await d.getByRole('combobox', { name: /^Einheit/ }).selectOption('spray');
  await dose('Morgens', '1');
  await d.getByLabel('Vorrat zählen').uncheck();
  ok(!(await d.getByLabel('Aktueller Bestand').isVisible()), 'stock fields hidden');
  await save();
  await btn(w.locator('header'), 'Medikament hinzufügen').click();
  await d.getByLabel('Name').fill('Schmerzmittel');
  await d.getByRole('combobox', { name: /^Rhythmus/ }).selectOption('needed');
  await d.getByLabel('Aktueller Bestand').fill('20');
  await save();
  ok((await w.locator('.intakes').count()) === 4, '3 times + as needed', await w.locator('.intakes').count());
  ok((await w.locator('.intakes').getByText('Wochenspritze').count()) === 0, 'weekly not today');
  ok((await w.locator('.intakes.due').count()) === 2, 'both morning times due at 8:05');
  await w.locator('summary').click();
  ok(
    await w.getByText('nächste Einnahme: Mo., 28.12.').isVisible(),
    'next weekly',
    await w.locator('details').textContent(),
  );
  await p.mouse.move(750, 890);
});
await step('take', async () => {
  await w.getByRole('checkbox', { name: /Präparat A/ }).check();
  await p.waitForTimeout(250);
  ok((await stock('Präparat A')) === 9, 'deducted');
  ok((await p.evaluate(() => document.activeElement.type)) === 'checkbox', 'focus kept');
  await w.getByRole('checkbox', { name: /Präparat A/ }).uncheck();
  await p.waitForTimeout(250);
  ok((await stock('Präparat A')) === 10, 'untick restores');
  await btn(w, 'Alle genommen').click();
  await p.waitForTimeout(250);
  const B = (await store()).meds[1];
  ok(B.stock === 199.5, 'all: half tablet deducted', B.stock);
  await btn(p, 'Rückgängig').last().click();
  await p.waitForTimeout(250);
  ok((await store()).meds[1].stock === 200, 'undo all');
  const n = w.locator('.needed');
  await n.getByRole('button', { name: /Einnahme eintragen/ }).click();
  await p.waitForTimeout(200);
  await p.clock.setFixedTime(new Date('2026-12-26T08:06:00'));
  await n.getByRole('button', { name: /Einnahme eintragen/ }).click();
  await p.waitForTimeout(200);
  ok((await stock('Schmerzmittel')) === 18 && (await n.getByText('2 ×').isVisible()), 'as needed twice');
  const last = n.getByRole('button', { name: /^zuletzt/ });
  ok((await last.textContent()) === 'zuletzt heute, 08:06', 'shows the last intake', await last.textContent());
  await last.click();
  const rows = await d.locator('li').allInnerTexts();
  ok(rows.length === 2 && /26\.12\.\s+08:06\s+1 Tablette/.test(rows[0]) && (await d.locator('h3').innerText()).replace(/\s+/g, ' ') === 'Dezember 2026 2 ×', 'history', JSON.stringify(rows));
  await d.getByRole('button', { name: 'Schließen' }).last().click();
  await p.waitForTimeout(300);
  await n.getByText('2 ×').click();
  await p.waitForTimeout(200);
  ok((await stock('Schmerzmittel')) === 19, 'undo last');
  ok((await last.textContent()) === 'zuletzt heute, 08:05', 'the one before is the last now', await last.textContent());
});
await step('nothing moves under the pointer', async () => {
  if (!(await w.locator('details[open]').count())) await w.locator('summary').click();
  const places = () => w.locator('li').locator('button:not(.edit), .dose, .label, strong').evaluateAll((all) => all.map((el) => { const { x, y, width } = el.getBoundingClientRect(); return [x + scrollX, y + scrollY, width].map(Math.round).join(); }).join(' '));
  await p.mouse.move(2, 2);
  const before = await places();
  const moved = [];
  for (const row of await w.locator('li').all()) {
    await row.hover();
    if (await places() !== before) moved.push(await row.textContent());
    if (await row.locator('.edit').evaluate(async (el) => { await Promise.all(el.getAnimations().map((a) => a.finished)); return getComputedStyle(el).opacity; }) !== '1') moved.push('no pencil');
  }
  ok(!moved.length, 'rows stay as they are', moved.join('|'));
  const box = w.getByRole('checkbox', { name: /Präparat B/ }).first();
  const was = await box.isChecked();
  await w.locator('.intake', { hasText: 'Präparat B' }).first().locator('.dose').click();
  await p.waitForTimeout(200);
  ok(await box.isChecked() !== was, 'the dose can be clicked, too');
  await w.locator('.intake', { hasText: 'Präparat B' }).first().locator('.dose').click();
  await p.waitForTimeout(200);
});
await step('rapid clicks', async () => {
  await w.locator('.intakes [type=checkbox]').evaluateAll((x) => x.forEach((c) => c.click()));
  await p.waitForTimeout(500);
  const s = await store();
  ok(Object.keys(s.log['2026-12-26']).length === 5 && s.meds[0].stock === 9, 'no intake lost', JSON.stringify(s.log));
});
await step('two tabs', async () => {
  const q = await ctx.newPage();
  await q.clock.setFixedTime(new Date('2026-12-26T08:05:00'));
  await q.goto('chrome://newtab/');
  await q.waitForTimeout(500);
  await q.getByRole('checkbox', { name: /Präparat A/ }).uncheck();
  await p.waitForTimeout(300);
  ok(!(await w.getByRole('checkbox', { name: /Präparat A/ }).isChecked()), 'other tab follows');
  await q.close();
  await w.getByRole('checkbox', { name: /Präparat A/ }).check();
  await p.waitForTimeout(200);
});
await step('warning colors', async () => {
  const border = () => w.locator('.notice.low').first().evaluate((el) => getComputedStyle(el).borderColor);
  const danger = await p.evaluate(() => { const x = document.createElement('i'); x.style.color = 'var(--danger)'; document.body.append(x); const { color } = getComputedStyle(x); x.remove(); return color; });
  ok(await w.locator('.notice.bad').count() === 0 && await border() !== danger, 'a low stock is no alarm');
  const change = (amount) => p.evaluate(async (n) => {
    const s = await import(chrome.runtime.getURL('/lib/store.js'));
    const { id } = Object.values(s.getState().widgets).find((x) => x.type === 'medication');
    const data = await s.getData(id);
    const item = data.meds.find((x) => x.name === 'Präparat A');
    const before = item.stock;
    item.stock = n;
    await s.setData(id, data);
    return before;
  }, amount);
  const before = await change(0);
  await p.reload();
  await w.locator('.notice').first().waitFor();
  ok(await w.locator('.notice.bad').count() === 1 && await w.locator('.notice.bad').evaluate((el) => getComputedStyle(el).borderColor) === danger, 'an empty one is');
  await change(before);
  await p.reload();
  await w.locator('.notice.low').first().waitFor();
});
await step('pack', async () => {
  await w
    .locator('.notice.low')
    .getByRole('button', { name: /Neue Packung/ })
    .click();
  await p.waitForTimeout(250);
  ok((await stock('Präparat A')) === 109 && (await w.locator('.notice.low').count()) === 0, 'pack added, warning gone');
});
await step('edit while taking', async () => {
  const li = w.locator('.intakes li', { hasText: 'Präparat A' });
  await li.hover();
  await li.locator('.edit').click();
  const [id, value] = Object.entries(await contents(p)).find(([, x]) => x?.meds);
  value.meds[0].stock = 50;
  // As an earlier version would have written it, so this also covers reading such records.
  await p.evaluate(([k, v]) => chrome.storage.local.set({ [`data:${k}`]: { value: v, by: 'other' } }), [id, value]);
  await d.getByLabel('Name').fill('Präparat A2');
  await save('Speichern');
  ok((await stock('Präparat A2')) === 50, 'untouched stock not overwritten');
});
await step('time in use', async () => {
  await btn(w, 'Einnahmezeiten').click();
  await d.locator('.times > div').first().getByRole('button').click();
  await save('Speichern');
  ok(await d.getByText('wird noch von Präparat A2 verwendet').isVisible(), 'time in use');
  await btn(d, 'Abbrechen').click();
});
await step('next days', async () => {
  await at('2026-12-28T06:00:00');
  ok(
    (await w.getByText('5 Einnahmen offen').count()) === 0 &&
      (await w.getByText('So., 27.12.: 4 Einnahmen offen').isVisible()),
    'yesterday open',
    await w.textContent(),
  );
  ok((await w.locator('.intakes').getByText('Wochenspritze').count()) === 1, 'weekly today');
  ok((await w.locator('.due').count()) === 0, 'nothing due at 6');
  await btn(w, 'Nachtragen').click();
  await w.getByRole('checkbox', { name: /Präparat A2/ }).check();
  await p.waitForTimeout(200);
  await btn(w, 'Rest als ausgelassen markieren').click();
  await p.waitForTimeout(300);
  ok((await w.getByText('ausgelassen', { exact: true }).count()) === 3, 'rest skipped');
  ok((await stock('Präparat A2')) === 49, 'past intake deducted, skipped not');
  await btn(w, 'Nächster Tag').click();
  ok(
    (await w.getByText('Heute, Mo., 28.12.').isVisible()) && (await btn(w, 'Nachtragen').count()) === 0,
    'back, no notice',
  );
});
await step('delete+undo', async () => {
  const li = w.locator('.intakes li', { hasText: 'Nasenspray' });
  await li.hover();
  await li.locator('.edit').click();
  await btn(d, 'Löschen').click();
  await p.waitForTimeout(250);
  ok((await store()).meds.length === 4, 'deleted');
  await btn(p, 'Rückgängig').last().click();
  await p.waitForTimeout(250);
  ok((await store()).meds[3].name === 'Nasenspray', 'undo');
});
await step('export', async () => {
  await p.locator('#toolbar').getByRole('button', { name: 'Einstellungen' }).click();
  await settingsTab(p, 'Sicherung');
  const dl = await exportWith(p, btn(d, 'Exportieren'));
  await dl.saveAs('med.json');
  ok(readFileSync('med.json', 'utf8').includes('Nasenspray'), 'in backup');
  await p.keyboard.press('Escape');
});
await step('narrow dark', async () => {
  await p.emulateMedia({ colorScheme: 'dark' });
  await p.setViewportSize({ width: 420, height: 900 });
  await p.waitForTimeout(300);
  await w.scrollIntoViewIfNeeded();
  ok(
    (await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)) && (await overlaps(p)) === 0,
    'no overflow',
  );
});
await step('remove asks', async () => {
  await btn(w, 'Widget entfernen').click();
  await d.waitFor(); // looks first whether there is anything to lose
  ok(await d.getByText('werden gelöscht').isVisible(), 'asks first');
  await btn(d, 'Abbrechen').click();
  ok((await w.count()) === 1, 'kept');
  await btn(w, 'Widget entfernen').click();
  await btn(d, 'Löschen').click();
  await p.waitForTimeout(300);
  ok((await w.count()) === 0, 'removed');
  await btn(p, 'Rückgängig').last().click();
  await p.waitForTimeout(400);
  ok((await store()).meds.length === 5, 'undo restores all');
});
ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
