import { start, ok, step, server } from './helpers.mjs';

const web = await server();
const { ctx, p, id, errors } = await start('quick-search', true, { permissions: ['clipboard-read', 'clipboard-write'] });
const box = p.locator('dialog.quick-search');
const input = box.getByRole('combobox');
const wait = (ms = 250) => p.waitForTimeout(ms);
const open = async (key = 'Control+k') => { await p.keyboard.press(key); await box.waitFor(); };
const close = async () => { await p.keyboard.press('Escape'); await box.waitFor({ state: 'detached' }); };
const type = async (text) => { await input.fill(text); await wait(); };
const labels = () => box.getByRole('option').locator('.label').allTextContents();
const chosen = () => box.locator('[aria-selected="true"] .label').textContent();
await ctx.route(/minecraft|google\./, (route) => route.fulfill({ contentType: 'text/html', body: '<title>Seite</title>' }));

await step('matching', async () => {
  const r = await p.evaluate(async () => {
    const { best, excerpt, fold, marked, score, wordsOf } = await import(chrome.runtime.getURL('/lib/find.js'));
    const rank = (query) => best([
      { title: 'Alte Karte', text: '' }, { title: 'Postkarten', text: '' }, { title: 'Karten', text: '' }, { title: 'Reise', text: 'Karten kaufen' },
    ], wordsOf(query), 9).map((x) => x.title);
    return {
      order: rank('karte'), missing: score('Karten', 'Berlin', wordsOf('karten hamburg')), both: score('Karten', 'Berlin', wordsOf('ber kar')) !== null,
      fold: fold('ÄÉß İ😀ø'), length: fold('ÄÉß İ😀ø').length === 'ÄÉß İ😀ø'.length,
      marked: marked('Über Käse', wordsOf('uber kase')).map((x) => [x.text, x.hit]),
      line: excerpt('# Einkauf\n\n- [ ] Brot\n- [x] Käse kaufen', wordsOf('kase')),
      long: excerpt(`${'Wort '.repeat(60)}Ziel ${'Ende '.repeat(60)}`, wordsOf('ziel')).text,
    };
  });
  ok(r.order.join() === 'Karten,Alte Karte,Postkarten,Reise', 'better hits come first', r.order.join());
  ok(r.missing === null && r.both, 'all words, in any order');
  ok(r.fold.startsWith('aeß') && r.length, 'accents are ignored, positions stay', r.fold);
  ok(JSON.stringify(r.marked) === '[["Über",true],[" ",false],["Käse",true]]', 'marks the original', JSON.stringify(r.marked));
  ok(r.line.line === 3 && r.line.text === 'Käse kaufen', 'line of a note without its signs', JSON.stringify(r.line));
  ok(r.long.startsWith('… ') && r.long.endsWith(' …') && r.long.includes('Ziel') && r.long.length < 100, 'long lines are cut', r.long);
});

await step('contents', async () => {
  await p.evaluate(async () => {
    const s = await import(chrome.runtime.getURL('/lib/store.js'));
    const add = async (type, title, value) => {
      const w = s.createWidget(type);
      w.title = title;
      await s.update((d) => { d.widgets[w.id] = w; for (const l of Object.values(d.layouts)) l.push({ id: w.id, col: 0, span: 1 }); });
      await s.setData(w.id, value);
      return w.id;
    };
    const work = await s.addProfile({ name: 'Arbeit', icon: 'briefcase', copy: false });
    await add('snippets', '', { snippets: [
      { id: 'a', title: 'Gruß', text: 'Viele Grüße\nMarc' }, { id: 'b', title: 'Kundennummer', text: 'geheim4711', hidden: true }, { id: 'c', title: '', text: 'git status' }] });
    const note = Object.values(s.getState().widgets).find((w) => w.type === 'notes');
    await s.setData(note.id, 'Hallo Welt');
    await s.switchTo(work);
    const far = await add('notes', 'Projekt', `${'Zeile\n\n'.repeat(80)}- [ ] Angebot für Hütte schreiben`);
    await s.update((d) => { d.widgets[far].collapsed = true; });
    await s.switchTo(s.getProfiles()[0].id);
  });
  await p.reload();
  await p.waitForSelector('.widget');
  await wait(500);
});

await step('open and close', async () => {
  await open();
  ok(await input.evaluate((el) => el === document.activeElement), 'Ctrl+K opens it, ready to type');
  ok(await box.getByRole('option').count() === 0 && await box.getByText('auswählen').isVisible(), 'explains the keys');
  await close();
  await open('Alt+k');
  await p.keyboard.press('Alt+k');
  await box.waitFor({ state: 'detached' });
  ok(true, 'Alt+K opens and closes');
  await open();
  await p.mouse.click(5, 5);
  await box.waitFor({ state: 'detached' });
  ok(true, 'a click beside it closes');
  await p.getByRole('button', { name: 'Einstellungen', exact: true }).click();
  await p.keyboard.press('Control+k');
  await wait();
  ok(await box.count() === 0, 'not over other dialogs');
  await p.keyboard.press('Escape');
  await wait();
  await p.mouse.click(700, 880, { button: 'right' });
  await wait();
  const item = p.locator('#context-menu').getByRole('button', { name: /^Schnellsuche/ });
  ok(/Alt\+K|Strg\+K/.test(await item.textContent()), 'the context menu tells the shortcut', await item.textContent());
  await item.click();
  await box.waitFor();
  await close();
});

await step('bookmarks', async () => {
  await open();
  await type('ro');
  ok((await labels())[0] === 'Router' && await chosen() === 'Router', 'found and selected', (await labels()).join());
  ok(await box.locator('mark').first().textContent() === 'Ro', 'marks the letters');
  ok((await box.locator('[aria-selected="true"] small').textContent()).includes('127.0.0.1:8123/router · Home'), 'address and folder');
  ok((await labels()).at(-1) === 'Im Web nach „ro“ suchen', 'web search comes last');
  ok(await input.getAttribute('aria-activedescendant') === await box.locator('[aria-selected="true"]').getAttribute('id'), 'screen readers follow');
  await p.keyboard.press('ArrowUp');
  ok((await chosen()).startsWith('Im Web'), 'arrow keys go round');
  await p.keyboard.press('ArrowDown');
  const [tab] = await Promise.all([ctx.waitForEvent('page'), p.keyboard.press('Control+Enter')]);
  await tab.waitForURL(/router/);
  ok(await p.locator('.widget').first().isVisible(), 'Ctrl+Enter opens a tab, the board stays');
  await tab.close();
  await p.bringToFront();
  await open();
  await type('script');
  await p.keyboard.press('Enter');
  await wait();
  ok(await p.locator('.widget').count() > 0 && await p.locator('.toast').count() > 0, 'scripts are not run', JSON.stringify([p.url(), await p.locator('.toast').allTextContents()]));
  await open();
  await input.pressSequentially('minecr');
  await p.keyboard.press('Enter'); // at once, before the results are there
  await p.waitForURL(/minecraft/);
  ok(true, 'fast typing and Enter open the page');
  await p.goto('chrome://newtab/');
  await p.waitForSelector('.widget');
  await wait(500);
});

await step('snippets', async () => {
  await open();
  await type('gruss');
  ok(!(await labels()).includes('Gruß'), 'ß is not ss');
  await type('grusse');
  await type('viele gru');
  ok(await chosen() === 'Gruß', 'found by its text', (await labels()).join());
  await p.keyboard.press('Enter');
  await wait(400);
  ok(await p.evaluate(() => navigator.clipboard.readText()) === 'Viele Grüße\nMarc', 'Enter copies all of it');
  await open();
  await type('4711');
  ok((await labels()).length === 1, 'hidden texts are not searched');
  await type('kundenn');
  ok(await chosen() === 'Kundennummer' && !(await box.innerHTML()).includes('4711'), 'only their titles, and they stay hidden');
  await close();
});

await step('notes', async () => {
  await open();
  await type('hallo');
  await p.keyboard.press('Enter');
  await wait(500);
  ok(await p.locator('.widget.type-notes.found').count() === 1, 'shows the note');
  await open();
  await type('hutte ang');
  ok((await box.locator('[aria-selected="true"]').textContent()).includes('Projekt · Arbeit'), 'also from another profile');
  await p.keyboard.press('Enter');
  await wait(900);
  ok(await p.locator('#profile-button').textContent() === 'Arbeit', 'switches there');
  const line = p.getByText('Angebot für Hütte schreiben');
  const place = await line.boundingBox();
  ok(place && place.y > 0 && place.y < 900, 'expands the note and scrolls to the line', JSON.stringify(place));
});

await step('events', async () => {
  await p.evaluate(async () => {
    const s = await import(chrome.runtime.getURL('/lib/store.js'));
    const { keep } = await import(chrome.runtime.getURL('/lib/calendars.js'));
    const { addDays, toDay } = await import(chrome.runtime.getURL('/lib/days.js'));
    const w = s.createWidget('calendar');
    await s.update((d) => { d.widgets[w.id] = w; for (const l of Object.values(d.layouts)) l.push({ id: w.id, col: 0, span: 1 }); });
    const [a, b] = ['https://calendar.google.com/calendar/ical/a/basic.ics', 'https://example.org/versteckt.ics'];
    await s.setData(w.id, { calendars: [{ url: a, name: 'Privat', color: 'red' }, { url: b, name: 'Versteckt', color: 'blue', hidden: true }] });
    const hour = 3600000;
    const now = Date.now();
    const today = toDay(new Date());
    const about = { place: '', text: '', link: null, meeting: null };
    await keep({
      [a]: { at: now, name: '', details: [{ ...about, title: 'Chorprobe', place: 'Gemeindehaus' }, { ...about, title: 'Zahnarzt', text: 'Versichertenkarte' }, { ...about, title: 'Urlaub Chorfreunde' }],
        events: [[0, now - 48 * hour, now - 47 * hour], [0, now + 48 * hour, now + 49 * hour], [0, now + 216 * hour, now + 217 * hour], [1, now - 3 * hour, now - 2 * hour], [1, now + 24 * hour, now + 25 * hour], [2, addDays(today, 1), addDays(today, 3)]] },
      [b]: { at: now, name: '', details: [{ ...about, title: 'Chor geheim' }], events: [[0, now + hour, now + 2 * hour]] },
    });
  });
  await p.reload();
  await p.waitForSelector('.widget');
  await wait(500);
  await open();
  await type('chor');
  const found = await labels();
  ok(found.filter((x) => x === 'Chorprobe').length === 1 && found.includes('Urlaub Chorfreunde') && !found.includes('Chor geheim'), 'upcoming ones, a series once, hidden calendars never', found.join());
  const expected = new Intl.DateTimeFormat('de', { day: 'numeric', month: 'short' }).format(Date.now() + 48 * 3600000);
  const about = await box.locator('[aria-selected="true"] small').textContent();
  ok(await chosen() === 'Chorprobe' && about.includes(expected) && about.endsWith(' · Gemeindehaus'), 'with the next date and the place', about);
  await type('versichertenk');
  await p.keyboard.press('Enter');
  const details = p.getByRole('dialog', { name: 'Zahnarzt' });
  await details.waitFor();
  ok(await details.getByText('Privat').isVisible() && await details.getByRole('link', { name: 'In Google Kalender öffnen' }).count() === 1, 'Enter shows the details');
  await p.keyboard.press('Escape');
  await wait(300);
});

await step('shortcut of the browser', async () => {
  const [worker] = ctx.serviceWorkers();
  const command = (page) => page.evaluate(() => chrome.tabs.getCurrent()).then((tab) =>
    worker.evaluate((x) => chrome.commands.onCommand.dispatch('quick-search', x), tab));
  await p.bringToFront();
  await command(p);
  await box.waitFor();
  ok(true, 'opens on the board that has the focus');
  await close();
  const other = await ctx.newPage();
  await other.goto(`chrome-extension://${id}/popup.html`);
  const [page] = await Promise.all([ctx.waitForEvent('page'), command(other)]);
  await page.locator('dialog.quick-search').waitFor();
  ok(!page.url().includes('#'), 'anywhere else, a new board opens with it', page.url());
  ok(await page.locator('#profile-button').textContent() === 'Arbeit', 'and the profile chosen last');
  await page.close();
  // A new tab whose address bar has the focus
  const fresh = await ctx.newPage();
  await fresh.goto(`chrome-extension://${id}/newtab.html`);
  await fresh.locator('.widget').first().waitFor();
  await fresh.evaluate(() => { document.hasFocus = () => false; });
  const single = await fresh.evaluate(() => history.length === 1);
  const [instead] = await Promise.all([ctx.waitForEvent('page'), command(fresh)]);
  await instead.locator('dialog.quick-search').waitFor();
  await wait(300);
  ok(fresh.isClosed() === single, 'takes the place of a tab without history', String([fresh.isClosed(), single]));
  await instead.close();
  await other.close();
});

await step('narrow and many', async () => {
  await p.bringToFront();
  await p.evaluate(async () => { for (let i = 0; i < 3000; i += 1) await chrome.bookmarks.create({ parentId: '2', title: `Seite ${i} mit einem sehr langen Titel, der nicht passt`, url: `https://example.org/${i}` }); });
  await p.setViewportSize({ width: 360, height: 500 });
  await open();
  const begin = Date.now();
  await input.fill('seite 29');
  await box.getByRole('option').nth(5).waitFor();
  const first = Date.now() - begin;
  ok(first < 1500 && (await labels()).length === 7, 'thousands of bookmarks are no problem', `${first} ms`);
  const { x, y, width, height } = await box.boundingBox();
  ok(x >= 0 && y >= 0 && x + width <= 360 && y + height <= 500, 'fits into a small window');
  ok(await box.locator('#quick-results').evaluate((el) => el.scrollWidth <= el.clientWidth), 'long titles are cut');
  for (let i = 0; i < 6; i += 1) await p.keyboard.press('ArrowDown');
  const [row, list] = [await box.locator('[aria-selected="true"]').boundingBox(), await box.locator('#quick-results').boundingBox()];
  ok(row.y + row.height <= list.y + list.height + 1, 'the selected line stays in view');
  await close();
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
web?.close();
