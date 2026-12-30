import { start, ok, step } from './helpers.mjs';

/* Reading iCalendar files, in the time zone of Berlin. */
const { ctx, p, errors } = await start('calendar-logic', false, { timezoneId: 'Europe/Berlin' });
const read = (lines, from = '2027-01-01', to = '2027-12-31', head = []) => p.evaluate(async ([text, a, b]) => {
  const { readCalendar } = await import(chrome.runtime.getURL('/lib/ical.js'));
  return readCalendar(text, a, b);
}, [['BEGIN:VCALENDAR', 'VERSION:2.0', ...head, ...lines, 'END:VCALENDAR'].join('\r\n'), from, to]);
const event = (...lines) => ['BEGIN:VEVENT', `UID:${Math.random()}`, ...(lines.some((x) => x.startsWith('SUMMARY')) ? [] : ['SUMMARY:Test']), ...lines, 'END:VEVENT'];
const berlin = (at) => new Intl.DateTimeFormat('sv', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' }).format(at);
const starts = (result) => result.events.map(([, at]) => (typeof at === 'string' ? at : berlin(at)));
const is = (got, wanted, name) => ok(JSON.stringify(got) === JSON.stringify(wanted), name, JSON.stringify(got).slice(0, 400));
const ZONED = 'TZID=Europe/Berlin';

await step('texts', async () => {
  const r = await read(event('DTSTART:20270105T090000Z', 'DTEND:20270105T100000Z', 'SUMMARY;LANGUAGE=de:Treffen\\, wichtig\\; ', ' wirklich', 'LOCATION:Haus 1\\nRaum 2',
    'DESCRIPTION:<b>Hallo</b><br>Zeile &amp\\; zwei<script>alert(1)</script> https://us02web.zoom.us/j/123?pwd=x', 'X-THING;A="x:y;z":1'), undefined, undefined, ['X-WR-CALNAME:Müll & Mehr']);
  is(r.name, 'Müll & Mehr', 'name of the calendar');
  is(r.details[0].title, 'Treffen, wichtig; wirklich', 'escaped and folded text');
  is(r.details[0].place, 'Haus 1, Raum 2', 'place on one line');
  ok(r.details[0].text.startsWith('Hallo\nZeile & zwei') && !r.details[0].text.includes('<'), 'descriptions lose their HTML', r.details[0].text);
  is(r.details[0].meeting, 'https://us02web.zoom.us/j/123?pwd=x', 'finds the meeting');
  is([await read([]).then((x) => x.events.length), await p.evaluate(async () => (await import(chrome.runtime.getURL('/lib/ical.js'))).readCalendar('<html>', '2027-01-01', '2027-02-01'))], [0, null], 'empty calendars are fine, web pages are none');
});

await step('days and lengths', async () => {
  is((await read(event('DTSTART;VALUE=DATE:20270105'))).events[0].slice(1), ['2027-01-05', '2027-01-05'], 'whole day');
  is((await read(event('DTSTART;VALUE=DATE:20270105', 'DTEND;VALUE=DATE:20270108'))).events[0].slice(1), ['2027-01-05', '2027-01-07'], 'several days, the end is the last one');
  const [, a, b] = (await read(event('DTSTART:20270105T090000Z', 'DURATION:PT1H30M'))).events[0];
  is([berlin(a), (b - a) / 60000], ['2027-01-05 10:00', 90], 'duration');
  is((await read(event(`DTSTART;${ZONED}:20261231T230000`, `DTEND;${ZONED}:20270101T010000`))).events.length, 1, 'reaches into the period');
  is((await read(event(`DTSTART;${ZONED}:20261231T220000`, `DTEND;${ZONED}:20270101T000000`))).events.length, 0, 'ends right before it');
  is((await read(event('DTSTART:20270105T090000Z', 'STATUS:CANCELLED'))).events.length, 0, 'cancelled');
  const declined = event('DTSTART:20270105T090000Z', 'ATTENDEE;PARTSTAT=DECLINED:mailto:Ich@example.org');
  is([(await read(declined, undefined, undefined, ['X-WR-CALNAME:ich@example.org'])).events.length, (await read(declined)).events.length], [0, 1], 'declined by the owner of the calendar');
});

await step('time zones', async () => {
  is(starts(await read(event('DTSTART;TZID=America/New_York:20270315T090000'))), ['2027-03-15 14:00'], 'other zone, summer time began earlier there');
  is(starts(await read(event('DTSTART:20270701T090000'), undefined, undefined, ['X-WR-TIMEZONE:Asia/Tokyo'])), ['2027-07-01 02:00'], 'zone of the calendar');
  is(starts(await read(event('DTSTART;TZID=/mozilla.org/20070129_1/Europe/London:20270105T090000'))), ['2027-01-05 10:00'], 'path in front of the name');
  const weekly = await read(event(`DTSTART;${ZONED}:20270315T090000`, 'RRULE:FREQ=WEEKLY;COUNT=4'));
  is(starts(weekly), ['2027-03-15 09:00', '2027-03-22 09:00', '2027-03-29 09:00', '2027-04-05 09:00'], 'stays at 9 when the clocks change');
  is(starts(await read(event(`DTSTART;${ZONED}:20270328T023000`))), ['2027-03-28 03:30'], 'time that does not exist');
  const own = ['BEGIN:VTIMEZONE', 'TZID:W. Europe Standard Time', 'BEGIN:STANDARD', 'DTSTART:16010101T030000', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=10', 'END:STANDARD',
    'BEGIN:DAYLIGHT', 'DTSTART:16010101T020000', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=3', 'END:DAYLIGHT', 'END:VTIMEZONE'];
  is(starts(await read([...own, ...event('DTSTART;TZID=W. Europe Standard Time:20270105T090000'), ...event('DTSTART;TZID=W. Europe Standard Time:20270705T090000')])),
    ['2027-01-05 09:00', '2027-07-05 09:00'], 'zones of Outlook, described in the file');
});

await step('repetitions', async () => {
  const days = async (start, rule, ...more) => starts(await read(event(`DTSTART;VALUE=DATE:${start}`, `RRULE:${rule}`, ...more)));
  is(await days('20200229', 'FREQ=YEARLY', ''), [], 'February 29 only in leap years');
  is(await days('19800614', 'FREQ=YEARLY'), ['2027-06-14'], 'birthday');
  is((await days('20270131', 'FREQ=MONTHLY')).slice(0, 3), ['2027-01-31', '2027-03-31', '2027-05-31'], 'the 31st, where there is one');
  is((await days('20270101', 'FREQ=MONTHLY;BYDAY=-1FR')).slice(1, 4), ['2027-01-29', '2027-02-26', '2027-03-26'], 'last Friday');
  is(await days('20270104', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=5'), ['2027-01-04', '2027-01-06', '2027-01-18', '2027-01-20', '2027-02-01'], 'every other week');
  is(await days('20270104', 'FREQ=DAILY;UNTIL=20270106'), ['2027-01-04', '2027-01-05', '2027-01-06'], 'until a day');
  is(starts(await read(event(`DTSTART;${ZONED}:20270104T090000`, 'RRULE:FREQ=DAILY;UNTIL=20270106T080000Z'))).length, 3, 'until a moment, included');
  is((await read(event(`DTSTART;${ZONED}:19950102T090000`, 'RRULE:FREQ=DAILY'))).events.length, 365, 'daily for decades');
  is(await days('20270104', 'FREQ=DAILY;COUNT=4', 'EXDATE;VALUE=DATE:20270105,20270106'), ['2027-01-04', '2027-01-07'], 'left out days');
  is(await days('20270104', 'FREQ=HOURLY'), ['2027-01-04'], 'rules that are not understood show the first event');
});

await step('changed events of a series', async () => {
  const uid = 'UID:serie';
  const r = await read(['BEGIN:VEVENT', uid, 'SUMMARY:Sport', `DTSTART;${ZONED}:20270104T180000`, `DTEND;${ZONED}:20270104T190000`, 'RRULE:FREQ=WEEKLY;COUNT=5', `EXDATE;${ZONED}:20270118T180000`, 'END:VEVENT',
    'BEGIN:VEVENT', uid, 'SUMMARY:Sport später', 'RECURRENCE-ID:20270111T170000Z', `DTSTART;${ZONED}:20270112T200000`, `DTEND;${ZONED}:20270112T210000`, 'END:VEVENT',
    'BEGIN:VEVENT', uid, 'SUMMARY:Sport', `RECURRENCE-ID;${ZONED}:20270125T180000`, `DTSTART;${ZONED}:20270125T180000`, 'STATUS:CANCELLED', 'END:VEVENT']);
  is(starts(r).sort(), ['2027-01-04 18:00', '2027-01-12 20:00', '2027-02-01 18:00'], 'moved, left out and cancelled');
  ok(r.details.some((x) => x.title === 'Sport später'), 'with its own title');
});

await step('large calendars', async () => {
  const many = Array.from({ length: 8000 }, (_, i) => event(`DTSTART;${ZONED}:20${String(10 + (i % 18)).padStart(2, '0')}0${1 + (i % 9)}1${i % 10}T090000`, 'DESCRIPTION:Text')).flat();
  const begin = Date.now();
  const r = await read(many);
  ok(Date.now() - begin < 4000 && r.events.length > 300, '8000 events', `${Date.now() - begin} ms, ${r.events.length}`);
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
