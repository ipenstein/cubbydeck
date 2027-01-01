import http from 'node:http';
import { start, ok, step } from './helpers.mjs';

const MINUTE = 60000;
const stamp = (at) => `${new Date(at).toISOString().replace(/[-:]|\.\d+/g, '').slice(0, 13)}00Z`;
const soon = (minutes) => Math.ceil((Date.now() + minutes * MINUTE) / MINUTE) * MINUTE;
const event = (uid, title, at, ...more) => ['BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${title}`, `DTSTART:${stamp(at)}`, `DTEND:${stamp(at + 30 * MINUTE)}`, ...more, 'END:VEVENT'];
let events = [];
let requests = 0;
const web = http.createServer((request, response) => {
  if (request.url !== '/a.ics') { response.end('Treffen'); return; }
  requests += 1;
  response.writeHead(200, { 'content-type': 'text/calendar; charset=utf-8' });
  response.end(['BEGIN:VCALENDAR', 'X-WR-CALNAME:Privat', ...events.flat(), 'END:VCALENDAR'].join('\r\n'));
});
await new Promise((resolve) => web.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${web.address().port}/a.ics`;

const { ctx, p, errors } = await start('calendar-reminders', true, { grantOptional: true });
const worker = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const w = p.locator('.type-calendar');
const d = p.locator('dialog[open]');
const wait = (ms = 900) => p.waitForTimeout(ms);
const shown = () => worker.evaluate(async () => Object.keys(await chrome.notifications.getAll()).filter((id) => id.startsWith('event-')));
const alarms = () => worker.evaluate(async () => Object.fromEntries((await chrome.alarms.getAll()).map((a) => [a.name, a.scheduledTime])));
const wake = (name) => worker.evaluate((n) => chrome.alarms.onAlarm.dispatch({ name: n }), name);
const spied = () => worker.evaluate(() => globalThis.spied);
const remind = async (label) => {
  await w.getByRole('button', { name: 'Kalender verwalten' }).click();
  await d.getByLabel('Erinnerung vor Terminen aus Privat').selectOption({ label });
  await d.getByRole('button', { name: 'Speichern' }).click();
  await wait();
};

await worker.evaluate(() => {
  globalThis.spied = [];
  const create = chrome.notifications.create.bind(chrome.notifications);
  chrome.notifications.create = (id, options) => { globalThis.spied.push(options); return create(id, options); };
});

await step('planning', async () => {
  const r = await p.evaluate(async () => {
    const { plan } = await import(chrome.runtime.getURL('/lib/reminders.js'));
    const M = 60000;
    const now = 1e12;
    const kept = { u: { details: [{ title: 'A' }, { title: 'B' }, { title: 'C' }, { title: 'D' }, { title: 'E' }], events: [[0, now + 5 * M, 0], [1, now + 25 * M, 0], [2, now - 10 * M, 0], [3, '2001-09-09', '2001-09-09'], [4, now - 2 * M, 0]] } };
    const wanted = [{ url: 'u', name: 'x', remind: 10 }];
    const first = plan(wanted, kept, [], now);
    const second = plan(wanted, kept, first.due.map((x) => x.key), now);
    return { due: first.due.map((x) => x.event.title).join(), next: (first.next - now) / M, again: second.due.length, none: plan([], kept, [], now) };
  });
  ok(r.due === 'E,A' && r.next === 15, 'due ones, just missed ones, and the time of the next', JSON.stringify(r));
  ok(r.again === 0 && r.none.next === null, 'each only once');
});

await step('off at first', async () => {
  events = [event('a', 'Zahnarzt', soon(8), 'LOCATION:Hauptstraße 1', 'DESCRIPTION:<b>Karte</b> &amp\\; Ausweis<br>mitnehmen'), event('b', 'Später', soon(200), `X-GOOGLE-CONFERENCE:${url.replace('a.ics', 'treffen')}`)];
  await p.getByRole('button', { name: 'Widget hinzufügen' }).click();
  await p.locator('#add-menu').getByRole('button', { name: 'Kalender', exact: true }).click();
  await wait(300);
  await w.getByRole('button', { name: 'Kalender hinzufügen' }).first().click();
  await d.getByLabel('Kalender-Links').fill(url);
  await d.getByRole('button', { name: 'Hinzufügen' }).click();
  await w.locator('.event').first().waitFor();
  await wait();
  ok((await shown()).length === 0 && Object.keys(await alarms()).length === 0, 'nobody is reminded unasked');
});

await step('remind', async () => {
  await remind('10 Minuten vorher');
  const [message] = await spied();
  ok((await shown()).length === 1 && message.title === 'Zahnarzt', 'at once if the time has come', JSON.stringify(message));
  ok(/^In [89] Minuten, \d\d:\d\d\nHauptstraße 1$/.test(message.message) && message.contextMessage === 'Privat' && !message.buttons, 'when, where and which calendar', JSON.stringify(message));
  const now = await alarms();
  ok(Math.abs(now['calendar-next'] - (soon(200) - 10 * MINUTE)) < 2 * MINUTE && now['calendar-refresh'], 'an alarm for the next one', JSON.stringify(now));
  await wake('calendar-next');
  await wait();
  ok((await spied()).length === 1, 'not twice');
});

await step('moved events, without an open board', async () => {
  events = [event('a', 'Zahnarzt', soon(8), 'DESCRIPTION:<b>Karte</b> &amp\\; Ausweis<br>mitnehmen'), event('b', 'Später', soon(4), `X-GOOGLE-CONFERENCE:${url.replace('a.ics', 'treffen')}`)];
  await worker.evaluate(async () => {
    const all = await chrome.storage.local.get('calendars');
    await chrome.storage.local.set(all);
  });
  await p.evaluate(async () => {
    const { keep, readKept } = await import(chrome.runtime.getURL('/lib/calendars.js'));
    const kept = await readKept();
    for (const x of Object.values(kept)) x.at -= 3600000;
    await keep(kept);
  });
  await p.goto('about:blank');
  const before = requests;
  await wake('calendar-refresh');
  await wait(1500);
  ok(requests === before + 1, 'the background loads them again');
  for (let i = 0; i < 120 && (await spied()).length < 2; i += 1) await wait(100);
  const last = (await spied()).at(-1);
  ok((await spied()).length === 2 && last.title === 'Später' && last.buttons?.[0].title === 'Videokonferenz öffnen', 'reminds at the new time', JSON.stringify(last));
  const [id] = (await shown()).slice(-1);
  const all = await shown();
  const links = await worker.evaluate((ids) => chrome.storage.session.get(ids), all);
  const meeting = Object.keys(links).find((x) => links[x].meeting) ?? id;
  const [page] = await Promise.all([ctx.waitForEvent('page'), worker.evaluate((x) => chrome.notifications.onButtonClicked.dispatch(x, 0), meeting)]);
  await page.waitForTimeout(400);
  ok(page.url().endsWith('/treffen') && !(await shown()).includes(meeting), 'its button opens the meeting', page.url());
  await page.close();
  await p.goto('chrome://newtab/');
  await w.locator('.event', { hasText: 'Zahnarzt' }).click();
  ok(await d.getByText('Karte & Ausweis').isVisible() && await d.getByText('mitnehmen').isVisible(), 'descriptions are readable, too');
  await p.keyboard.press('Escape');
  await wait(300);
});

await step('with the pomodoro timer', async () => {
  const before = (await shown()).length;
  await worker.evaluate(async () => {
    const plan = { focus: 25, short: 5, long: 15, rounds: 4, auto: false, quietBreaks: true };
    await chrome.storage.local.set({ pomodoro: { phase: 'focus', round: 1, endsAt: Date.now() + 100, remaining: null, plan, volume: 0.5 } });
  });
  await wait(300);
  await wake('pomodoro-end');
  await wait();
  ok(before > 0 && (await shown()).length === before, 'its notifications leave those of events alone', String(before));
});

await step('turn off', async () => {
  await remind('Keine Erinnerung');
  const now = await alarms();
  ok(!now['calendar-next'] && !now['calendar-refresh'], 'no alarms are left', JSON.stringify(now));
  await remind('10 Minuten vorher');
  await w.getByRole('button', { name: 'Kalender verwalten' }).click();
  await d.getByLabel('Im Widget zeigen').uncheck();
  ok(await d.getByLabel('Erinnerung vor Terminen').isDisabled(), 'hidden calendars don\'t remind');
  await d.getByRole('button', { name: 'Speichern' }).click();
  await wait();
  ok(!(await alarms())['calendar-refresh'], 'and need no alarm');
  const all = JSON.stringify(await p.evaluate(() => chrome.storage.local.get(null)));
  ok(!/Zahnarzt|Später/.test(all), 'titles are stored encrypted only');
});

ok(!errors.filter((x) => !/Failed to load resource/.test(x)).length, 'no errors', JSON.stringify(errors));
await ctx.close();
web.closeAllConnections();
web.close();
