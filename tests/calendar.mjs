import http from 'node:http';
import { start, ok, step, contents, exportWith, settingsTab } from './helpers.mjs';

const pad = (n) => String(n).padStart(2, '0');
const at = (days, time) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${time ? `T${time}00` : ''}`;
};
const event = (uid, title, start, end, ...more) => ['BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${title}`, `DTSTART${start.includes('T') ? '' : ';VALUE=DATE'}:${start}`, `DTEND${end.includes('T') ? '' : ';VALUE=DATE'}:${end}`, ...more, 'END:VEVENT'];
const file = (name, ...events) => ['BEGIN:VCALENDAR', `X-WR-CALNAME:${name}`, ...events.flat(), 'END:VCALENDAR'].join('\r\n');
let extra = [];
let broken = false;
let requests = 0;
const files = {
  '/privat/basic.ics': () => file('ich@example.org',
    event('a', 'Zahnarzt', at(0, '2350'), at(0, '2359'), 'LOCATION:Hauptstraße 1', 'DESCRIPTION:Karte mitnehmen https://example.org/info'),
    event('b', 'Urlaub', at(1), at(4)), event('c', '<img src=x onerror=alert(1)>', at(2, '0900'), at(2, '1000'), 'X-GOOGLE-CONFERENCE:https://meet.google.com/abc'),
    event('d', 'Weit weg', at(30, '0900'), at(30, '1000')), extra),
  '/feiertage.ics': () => file('Feiertage', event('f', 'Feiertag', at(1), at(2))),
};
const web = http.createServer((request, response) => {
  requests += 1;
  const found = files[request.url];
  response.writeHead(broken ? 500 : found || request.url === '/seite' ? 200 : 404, { 'content-type': found ? 'text/calendar; charset=utf-8' : 'text/html' });
  response.end(broken ? '' : found?.() ?? '<title>Seite</title>');
});
await new Promise((resolve) => web.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${web.address().port}`;

const { ctx, p, errors } = await start('calendar', true, { grantOptional: true });
const w = p.locator('.type-calendar');
const d = p.locator('dialog[open]');
const wait = (ms = 350) => p.waitForTimeout(ms);
const press = async (name, scope = w) => { await scope.getByRole('button', { name, exact: true }).first().click(); await wait(); };
const titles = () => w.locator('.event .label').allTextContents();
const day = (n) => { const x = at(n); return w.locator(`[data-day="${x.slice(0, 4)}-${x.slice(4, 6)}-${x.slice(6)}"]`); };
const kept = () => p.evaluate(async () => (await chrome.storage.local.get('calendars')).calendars);

await step('add', async () => {
  await p.getByRole('button', { name: 'Widget hinzufügen' }).click();
  await p.locator('#add-menu').getByRole('button', { name: 'Kalender', exact: true }).click();
  await wait();
  ok(await w.getByText('Noch keine Kalender').isVisible(), 'empty at first');
  await press('Kalender hinzufügen');
  const field = d.getByLabel('Kalender-Links');
  ok(await field.evaluate((el) => el === document.activeElement), 'ready to paste');
  await field.fill('das ist keiner');
  await press('Hinzufügen', d);
  ok(await d.getByText('keine Webadresse').isVisible(), 'no address');
  await field.fill(`${base}/seite`);
  await press('Hinzufügen', d);
  ok(await d.getByText('nicht zu einem Kalender').isVisible(), 'web page');
  await field.fill(`${base}/privat/basic.ics\n${base}/fehlt.ics\n${base}/feiertage.ics`);
  await press('Hinzufügen', d);
  ok(await d.getByText('Hinzugefügt: 2').isVisible() && (await field.inputValue()) === `${base}/fehlt.ics`, 'the good ones are added, the others stay', await field.inputValue());
  await field.fill(`${base}/feiertage.ics`);
  await press('Hinzufügen', d);
  ok(await d.getByText('schon dabei').isVisible(), 'not twice');
  await p.keyboard.press('Escape');
  await wait();
  const [{ calendars }] = Object.values(await contents(p)).filter((x) => x?.calendars);
  ok(calendars.map((c) => c.name).join() === 'Mein Kalender,Feiertage' && calendars[0].color !== calendars[1].color, 'names and colors', JSON.stringify(calendars));
});

await step('list', async () => {
  const t = await titles();
  ok(t.join('|') === ['Zahnarzt', 'Feiertag', 'Urlaub', 'Urlaub', '<img src=x onerror=alert(1)>', 'Urlaub'].join('|'), 'the coming days, whole days first', t.join('|'));
  const heads = await w.locator('.event-day').allTextContents();
  ok(/^Heute, /.test(heads[0]) && /^Morgen, /.test(heads[1]), 'days', heads.join('|'));
  ok((await w.locator('.event-about').first().textContent()) === '23:50 – 23:59 · Hauptstraße 1', 'time and place', await w.locator('.event-about').first().textContent());
  ok(await w.locator('img').count() === 0, 'titles are only text');
  ok(await w.getByRole('link', { name: /^Videokonferenz öffnen/ }).getAttribute('href') === 'https://meet.google.com/abc', 'link to the meeting');
  await press('Zahnarzt', { getByRole: () => w.locator('.event', { hasText: 'Zahnarzt' }) });
  ok(await d.getByText('Karte mitnehmen').isVisible() && await d.getByRole('link', { name: 'https://example.org/info' }).count() === 1 && await d.getByText('Mein Kalender').isVisible(), 'details');
  ok(await d.getByRole('button', { name: 'Abbrechen' }).count() === 0, 'nothing to cancel');
  await press('Schließen', d);
});

await step('month', async () => {
  ok(await day(0).getAttribute('aria-current') === 'date' && await day(0).locator('i').count() === 1, 'today with a dot');
  if (await day(1).count()) ok(await day(1).locator('i').count() === 2, 'one dot per calendar');
  await day(0).click();
  await wait();
  ok((await titles()).join() === 'Zahnarzt' && await day(0).getAttribute('aria-pressed') === 'true', 'shows a single day');
  ok(await day(0).evaluate((el) => el === document.activeElement), 'keeps the focus');
  await p.keyboard.press('ArrowRight');
  ok(await day(1).evaluate((el) => el === document.activeElement), 'arrow keys walk through the days, also into the next month');
  await p.keyboard.press('Enter');
  await wait();
  ok((await titles()).join() === 'Feiertag,Urlaub', 'and choose one', (await titles()).join());
  await press('Kommende Termine zeigen');
  ok((await titles()).length === 6, 'back');
  const name = await w.locator('.month-nav strong').textContent();
  for (let i = 0; i < 2; i += 1) await press('Nächster Monat');
  const other = await w.locator('.month-nav strong').textContent();
  for (let i = 0; i < 2; i += 1) await press('Vorheriger Monat');
  ok(other !== name && (await w.locator('.month-nav strong').textContent()) === name, 'other months', `${name} ${other}`);
  ok(await w.locator('.day[tabindex="0"]').count() === 1, 'one stop for Tab');
});

await step('refresh and errors', async () => {
  extra = event('n', 'Neu', at(0, '2355'), at(0, '2359'));
  const before = requests;
  await p.reload();
  await w.locator('.event').first().waitFor();
  await wait(500);
  ok(requests === before, 'a new tab asks nobody');
  await press('Jetzt aktualisieren');
  await wait();
  ok((await titles()).includes('Neu'), 'refreshes on demand');
  broken = true;
  await press('Jetzt aktualisieren');
  await wait();
  ok((await titles()).includes('Zahnarzt') && await w.getByText('Mein Kalender: Gerade nicht erreichbar').isVisible(), 'keeps the events when a site is down');
  broken = false;
  await press('Jetzt aktualisieren');
  await wait();
  ok(await w.locator('.feed-error').count() === 0, 'fine again');
});

await step('private data', async () => {
  const all = JSON.stringify(await p.evaluate(async () => [await chrome.storage.local.get(null), { ...localStorage }]));
  ok(!/Zahnarzt|basic\.ics|Hauptstra/.test(all) && (await kept()).box, 'links and events are encrypted');
});

await step('manage', async () => {
  await press('Kalender verwalten');
  const row = d.locator('.calendar-rows > div');
  await row.nth(0).getByRole('textbox').fill('Privat');
  const button = row.nth(0).locator('.color-button');
  const before = await button.evaluate((el) => getComputedStyle(el).backgroundImage);
  await button.click();
  const palette = d.locator('.color-palette:popover-open');
  await palette.locator('input:focus').waitFor(); // it is placed and gets the focus a moment after it opens
  ok(await palette.getByRole('radio').count() === 14 && await palette.getByRole('radio', { name: 'Blau' }).isChecked(), 'all colors to see');
  const box = await palette.boundingBox();
  ok(box.x >= 0 && box.x + box.width <= 1500 && box.y >= 0 && box.y + box.height <= 900, 'inside the window');
  await p.keyboard.press('ArrowRight');
  ok(await button.getAttribute('aria-label') !== 'Farbe von Mein Kalender: Blau' && await palette.count() === 1, 'arrow keys try them out');
  await p.keyboard.press('Enter');
  ok(await palette.count() === 0 && await d.count() === 1, 'Enter takes it, the form stays');
  await button.click();
  await palette.getByRole('radio', { name: 'Rot' }).click();
  ok(await palette.count() === 0 && await button.evaluate((el) => getComputedStyle(el).backgroundImage) !== before, 'a click takes it');
  await row.nth(1).getByLabel('Im Widget zeigen').uncheck();
  await press('Speichern', d);
  ok(!(await titles()).includes('Feiertag'), 'hides a calendar');
  ok(Object.values(await contents(p)).find((x) => x?.calendars).calendars[0].color === 'red', 'the color is saved');
  await w.locator('.event').first().click();
  ok(await d.getByText('Privat', { exact: true }).isVisible(), 'new name');
  await p.keyboard.press('Escape');
  await wait();
  await press('Kalender verwalten');
  await row.nth(1).getByRole('button', { name: 'Feiertage entfernen' }).click();
  await press('Speichern', d);
  const urls = await p.evaluate(async () => Object.keys(await (await import(chrome.runtime.getURL('/lib/calendars.js'))).readKept()));
  ok(urls.length === 1 && urls[0].includes('privat'), 'a removed calendar takes its events along', urls.join());
});

await step('backup and narrow widget', async () => {
  await p.getByRole('button', { name: 'Einstellungen', exact: true }).click();
  await settingsTab(p, 'Sicherung');
  const download = await exportWith(p, d.getByRole('button', { name: 'Exportieren' }), 'langes Passwort');
  ok(Boolean(download), 'can be exported');
  await p.keyboard.press('Escape');
  await wait();
  await p.setViewportSize({ width: 340, height: 800 });
  await p.evaluate(() => { document.documentElement.dataset.text = 'large'; });
  await wait();
  ok(await w.evaluate((el) => [...el.querySelectorAll('.widget-body, .month-days')].every((x) => x.scrollWidth <= x.clientWidth)), 'fits into a narrow window with large text');
  await p.setViewportSize({ width: 1500, height: 900 });
});

await step('provider', async () => {
  const r = await p.evaluate(async () => {
    const { calendarAddress, pageOf } = await import(chrome.runtime.getURL('/lib/calendars.js'));
    return [calendarAddress('webcal://example.org/a.ics'), calendarAddress('javascript:alert(1)'), pageOf('https://calendar.google.com/calendar/ical/x/basic.ics', '2027-01-05'), pageOf('https://example.org/a.ics', '2027-01-05')];
  });
  ok(JSON.stringify(r) === JSON.stringify(['https://example.org/a.ics', null, 'https://calendar.google.com/calendar/r/day/2027/1/5', null]), 'addresses', JSON.stringify(r));
});

await step('remove', async () => {
  await p.reload();
  await w.waitFor();
  await w.getByRole('button', { name: 'Widget entfernen' }).click();
  await wait(700);
  ok(await kept() === undefined, 'the events go with the last calendar widget');
  await p.locator('.toast').getByRole('button', { name: 'Rückgängig' }).click();
  await w.locator('.event').first().waitFor();
  ok(true, 'undo loads them again');
});

ok(!errors.filter((x) => !/Failed to load resource/.test(x)).length, 'no errors', JSON.stringify(errors));
await ctx.close();
web.closeAllConnections();
web.close();
