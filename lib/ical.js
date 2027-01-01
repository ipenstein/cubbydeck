/*
 * Reads calendars in the iCalendar format (RFC 5545) and works out when their events take place.
 *
 * Two kinds of numbers: an instant is a usual timestamp in ms. A wall time is what a clock shows somewhere, as the
 * timestamp it would have in UTC. Repetitions are counted in wall time, so a weekly event at 9 stays at 9 all year.
 */
import { toDay } from './days.js';

const DAY = 86400000;
const MAX_EVENTS = 4000; // per calendar, in the period asked for
const MAX_STEPS = 60000; // of one repetition
const TEXT_LENGTH = 1500;

/* ---------- Lines and values ---------- */

const unescape = (text) => text.replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));

/** "DTSTART;TZID=Europe/Berlin:20261230T090000" as { name, params, value } */
function readLine(line) {
  const match = /^([\w-]+)((?:;[\w-]+=(?:"[^"]*"|[^";:,]*)(?:,(?:"[^"]*"|[^";:,]*))*)*):(.*)$/s.exec(line);
  if (!match) return null;
  const params = {};
  for (const [, key, value] of match[2].matchAll(/;([\w-]+)=((?:"[^"]*"|[^";:])*)/g)) params[key.toUpperCase()] = value.replaceAll('"', '');
  return { name: match[1].toUpperCase(), params, value: match[3] };
}

/** The components of a file as a tree: { name, lines, parts }. null if it is no calendar. */
function readTree(text) {
  if (!/^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text)) return null;
  const root = { name: '', lines: [], parts: [] };
  const open = [root];
  for (const raw of text.replace(/^\uFEFF/, '').replace(/\r?\n[ \t]/g, '').split(/\r\n|\n|\r/)) {
    const line = readLine(raw);
    if (!line) continue;
    if (line.name === 'BEGIN') {
      const part = { name: line.value.trim().toUpperCase(), lines: [], parts: [] };
      open.at(-1).parts.push(part);
      open.push(part);
    } else if (line.name === 'END') {
      if (open.length > 1) open.pop();
    } else {
      open.at(-1).lines.push(line);
    }
  }
  return root.parts.find((x) => x.name === 'VCALENDAR') ?? null;
}

const all = (part, name) => part.lines.filter((x) => x.name === name);
const one = (part, name) => part.lines.find((x) => x.name === name);
const textOf = (part, name) => unescape(one(part, name)?.value ?? '').trim();

/** { wall, date, utc } of "20261230", "20261230T090000" or "20261230T090000Z", null if it is none of them. */
function readTime(value) {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map((x) => Number(x ?? 0));
  return { wall: Date.UTC(y, mo - 1, d, h, mi, s), date: m[4] === undefined, utc: Boolean(m[7]) };
}

/** ms of "PT1H30M", "P1D" or "P2W" */
function readDuration(value) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value.trim());
  if (!m) return null;
  const [w, d, h, mi, s] = m.slice(2).map((x) => Number(x ?? 0));
  return (m[1] === '-' ? -1 : 1) * ((w * 7 + d) * DAY + h * 3600000 + mi * 60000 + s * 1000);
}

/* ---------- Repetitions ---------- */

const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const weekday = (day) => new Date(day).getUTCDay();
const monthLength = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const numbers = (value) => value?.split(',').map(Number).filter(Number.isInteger) ?? null;

function readRule(value) {
  const parts = Object.fromEntries(value.toUpperCase().split(';').map((x) => x.split('=').map((y) => y.trim())));
  const known = ['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'BYMONTHDAY', 'BYMONTH', 'BYYEARDAY', 'BYSETPOS', 'WKST'];
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(parts.FREQ) || Object.keys(parts).some((x) => x && !known.includes(x) && !x.startsWith('X-'))) return null;
  return {
    freq: parts.FREQ,
    interval: Math.max(1, Number(parts.INTERVAL) || 1),
    count: Number(parts.COUNT) || Infinity,
    until: parts.UNTIL ? readTime(parts.UNTIL) : null,
    days: parts.BYDAY?.split(',').flatMap((x) => {
      const m = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(x.trim());
      return m ? [{ nth: Number(m[1] ?? 0), day: WEEKDAYS.indexOf(m[2]) }] : [];
    }) ?? null,
    monthDays: numbers(parts.BYMONTHDAY),
    months: numbers(parts.BYMONTH),
    yearDays: numbers(parts.BYYEARDAY),
    positions: numbers(parts.BYSETPOS),
    weekStart: Math.max(0, WEEKDAYS.indexOf(parts.WKST ?? 'MO')),
  };
}

/** Days between two (both included) that fit a list like 2MO,-1FR, counted within them. */
function nthDays(first, last, days) {
  const result = [];
  for (const { nth, day } of days) {
    const start = first + ((day - weekday(first) + 7) % 7) * DAY;
    const count = Math.floor((last - start) / DAY / 7) + 1;
    if (!nth) for (let i = 0; i < count; i += 1) result.push(start + i * 7 * DAY);
    else {
      const i = nth > 0 ? nth - 1 : count + nth;
      if (i >= 0 && i < count) result.push(start + i * 7 * DAY);
    }
  }
  return result;
}

const fits = (day, { months, monthDays, days }) => {
  const date = new Date(day);
  if (months && !months.includes(date.getUTCMonth() + 1)) return false;
  if (monthDays) {
    const [n, length] = [date.getUTCDate(), monthLength(date.getUTCFullYear(), date.getUTCMonth())];
    if (!monthDays.some((x) => (x > 0 ? x : length + 1 + x) === n)) return false;
  }
  return !days || days.some((x) => x.day === date.getUTCDay());
};

function daysOfMonth(y, m, rule, startDate) {
  const first = Date.UTC(y, m, 1);
  const length = monthLength(y, m);
  if (rule.monthDays) {
    return Array.from({ length }, (_, i) => first + i * DAY).filter((day) => fits(day, { monthDays: rule.monthDays, days: rule.days }));
  }
  if (rule.days) return nthDays(first, first + (length - 1) * DAY, rule.days);
  return startDate <= length ? [first + (startDate - 1) * DAY] : [];
}

/** Days of the n-th period of a rule, counted from the one with the first day. */
function daysOfPeriod(rule, startDay, n) {
  const start = new Date(startDay);
  const [y, m, d] = [start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()];
  const step = n * rule.interval;
  if (rule.freq === 'DAILY') return [startDay + step * DAY].filter((day) => fits(day, rule));
  if (rule.freq === 'WEEKLY') {
    const week = startDay - ((weekday(startDay) - rule.weekStart + 7) % 7) * DAY + step * 7 * DAY;
    const wanted = rule.days?.map((x) => x.day) ?? [weekday(startDay)];
    return Array.from({ length: 7 }, (_, i) => week + i * DAY)
      .filter((day) => wanted.includes(weekday(day)) && fits(day, { months: rule.months, monthDays: rule.monthDays }));
  }
  if (rule.freq === 'MONTHLY') {
    const month = new Date(Date.UTC(y, m + step, 1));
    if (rule.months && !rule.months.includes(month.getUTCMonth() + 1)) return [];
    return daysOfMonth(month.getUTCFullYear(), month.getUTCMonth(), rule, d);
  }
  const year = y + step;
  if (rule.yearDays) {
    const [first, length] = [Date.UTC(year, 0, 1), (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / DAY];
    return rule.yearDays.map((x) => (x > 0 ? x : length + 1 + x)).filter((x) => x > 0 && x <= length)
      .map((x) => first + (x - 1) * DAY).filter((day) => fits(day, rule));
  }
  if (rule.days && !rule.months && !rule.monthDays) return nthDays(Date.UTC(year, 0, 1), Date.UTC(year, 11, 31), rule.days);
  const months = rule.months?.map((x) => x - 1) ?? (rule.monthDays ? Array.from({ length: 12 }, (_, i) => i) : [m]);
  return months.flatMap((month) => daysOfMonth(year, month, rule, d));
}

const PERIOD = { DAILY: 1, WEEKLY: 7, MONTHLY: 31, YEARLY: 366 }; // days, at most

/** Wall times of a repetition from its start up to "to". Those long before "from" may be missing. isOver(wall): after the end of the rule. */
export function repeat(start, rule, from, to, isOver = () => false) {
  const startDay = Math.floor(start / DAY) * DAY;
  const time = start - startDay;
  const result = [start]; // the first one counts, even if the rule doesn't fit it
  let count = 1;
  // Without a number to count to, everything before the period can be skipped.
  let n = rule.count === Infinity ? Math.max(0, Math.floor((from - start) / DAY / (PERIOD[rule.freq] * rule.interval)) - 1) : 0;
  for (let steps = 0; steps < MAX_STEPS; steps += 1, n += 1) {
    let days = [...new Set(daysOfPeriod(rule, startDay, n))].sort((a, b) => a - b);
    if (rule.positions) days = days.filter((_, i) => rule.positions.includes(i + 1) || rule.positions.includes(i - days.length));
    for (const day of days) {
      const wall = day + time;
      if (wall <= start) continue;
      if (count >= rule.count || wall > to || isOver(wall)) return result;
      count += 1;
      result.push(wall);
    }
    // Periods can be empty for years, like February 30.
    if (startDay + n * rule.interval * (rule.freq === 'YEARLY' ? 365 : PERIOD[rule.freq] === 31 ? 28 : PERIOD[rule.freq]) * DAY > to + 366 * DAY) return result;
  }
  return result;
}

/* ---------- Time zones ---------- */

const formats = new Map(); // IANA name -> Intl.DateTimeFormat, null if the browser doesn't know it
function formatOf(zone) {
  if (!formats.has(zone)) {
    let format = null;
    try {
      format = new Intl.DateTimeFormat('en-US', {
        timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
      });
    } catch { /* not a name of the time zone database */ }
    formats.set(zone, format);
  }
  return formats.get(zone);
}

function wallIn(format, instant) {
  const p = Object.fromEntries(format.formatToParts(instant).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

/** Instant of a wall time. One that is skipped in spring moves on by an hour. */
function fromZone(format, wall) {
  const offset = (instant) => wallIn(format, instant) - instant;
  const first = wall - offset(wall);
  const second = wall - offset(first);
  if (offset(second) === offset(first)) return second;
  return Math.max(first, second);
}

const readOffset = (value) => {
  const m = /^([+-])(\d\d)(\d\d)(\d\d)?$/.exec(value?.trim() ?? '');
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 3600000 + Number(m[3]) * 60000 + Number(m[4] ?? 0) * 1000) : null;
};

/** Time zone described in the file itself, for names only its program knows: a function wall => instant. */
function ownZone(part) {
  const rules = part.parts.flatMap((x) => {
    const [start, offset, before] = [readTime(one(x, 'DTSTART')?.value ?? ''), readOffset(one(x, 'TZOFFSETTO')?.value), readOffset(one(x, 'TZOFFSETFROM')?.value)];
    if (!start || offset === null) return [];
    const rule = one(x, 'RRULE');
    return [{ start: start.wall, offset, before: before ?? offset, rule: rule && readRule(rule.value), dates: all(x, 'RDATE').flatMap((l) => l.value.split(',')).flatMap((v) => readTime(v)?.wall ?? []) }];
  });
  if (!rules.length) return null;
  const years = new Map(); // changes up to the end of a year, as this is asked for every single event
  const changesUntil = (year) => {
    if (!years.has(year)) {
      const [from, to] = [Date.UTC(year - 1, 0, 1), Date.UTC(year + 1, 0, 1)];
      years.set(year, rules.flatMap((r) => [...r.dates, ...(r.rule ? repeat(r.start, { ...r.rule, until: null }, from, to,
        (wall) => r.rule.until !== null && wall - r.before > r.rule.until.wall) : [r.start])].map((at) => ({ at, offset: r.offset }))).sort((a, b) => a.at - b.at));
    }
    return years.get(year);
  };
  const first = rules.reduce((a, b) => (b.start < a.start ? b : a));
  return (wall) => wall - (changesUntil(new Date(wall).getUTCFullYear()).findLast((x) => x.at <= wall)?.offset ?? first.before);
}

/** Returns a function (time, params) => instant for the times of a file. */
function zonesOf(calendar) {
  const own = new Map(calendar.parts.filter((x) => x.name === 'VTIMEZONE').map((x) => [textOf(x, 'TZID'), x]));
  const known = new Map();
  const here = (wall) => {
    const d = new Date(wall);
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()).getTime();
  };
  const converter = (id) => {
    if (!known.has(id)) {
      // Some programs put a path in front: /mozilla.org/20070129_1/Europe/Berlin
      const name = [id, id.split('/').slice(-2).join('/')].find((x) => x && formatOf(x));
      known.set(id, (name && ((wall) => fromZone(formatOf(name), wall))) || (own.has(id) && ownZone(own.get(id))) || here);
    }
    return known.get(id);
  };
  const standard = textOf(calendar, 'X-WR-TIMEZONE');
  return (time, params) => (time.utc ? time.wall : converter(params.TZID ?? standard)(time.wall));
}

/* ---------- Events ---------- */

/** Text of a description, which often is HTML. */
function plainText(text) {
  if (!/<\/?[a-z][^>]*>/i.test(text)) return text;
  const html = text.replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, '$&\n').replace(/<li[^>]*>/gi, '$&• ');
  if (globalThis.DOMParser) return new DOMParser().parseFromString(html, 'text/html').body.textContent;
  // The background has no DOM. This knows the usual characters, and nothing of it is ever used as HTML.
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return html.replace(/<(script|style)\b.*?<\/\1>/gis, '').replace(/<[^>]*>/g, '')
    .replace(/&(?:#(\d{1,6})|(\w+));/g, (all, code, name) => (code ? String.fromCodePoint(Math.min(Number(code), 0x10ffff)) : named[name] ?? all));
}
const tidy = (text) => plainText(text).replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, TEXT_LENGTH);

const webAddress = (value) => (/^https?:\/\//i.test(value) && URL.canParse(value) ? new URL(value).href : null);
const MEETINGS = /https:\/\/(?:[\w-]+\.)*(?:zoom\.us\/(?:j|my|w|s)\/|meet\.google\.com\/|teams\.microsoft\.com\/l\/meetup|teams\.live\.com\/meet|webex\.com\/|meet\.jit\.si\/|whereby\.com\/)[^\s<>"')\]]*/i;

const dayOf = (wall) => new Date(wall).toISOString().slice(0, 10);

/**
 * Events of a calendar that touch the days from "from" to "to" (like "2026-12-30", both included):
 *   { name, details: [{ title, place, text, link, meeting }], events: [[detail, start, end]] }
 * start and end are timestamps, or days for events that last whole days. Such an end is the last day.
 * Returns null if the text is no calendar.
 */
export function readCalendar(text, from, to) {
  const calendar = readTree(text);
  if (!calendar) return null;
  const name = textOf(calendar, 'X-WR-CALNAME') || textOf(calendar, 'NAME');
  const toInstant = zonesOf(calendar);
  const [first, last] = [Date.parse(from), Date.parse(to)]; // as wall times
  const details = [];
  const events = [];

  const series = new Map(); // uid -> { main, changed: Map(key -> part) }
  calendar.parts.filter((x) => x.name === 'VEVENT').forEach((part, i) => {
    const uid = one(part, 'UID')?.value ?? `none-${i}`;
    if (!series.has(uid)) series.set(uid, { main: [], changed: [] });
    series.get(uid)[one(part, 'RECURRENCE-ID') ? 'changed' : 'main'].push(part);
  });

  /** Days are compared as days, times as instants, so a moved event is recognized in any time zone. */
  const keyOf = (line, value = line.value) => {
    const time = readTime(value);
    if (!time) return null;
    return time.date ? dayOf(time.wall) : toInstant(time, line.params);
  };

  /** This person has declined. Google names the main calendar after the address of its owner. */
  const isDeclined = (part) => name.includes('@') && all(part, 'ATTENDEE')
    .some((x) => x.params.PARTSTAT === 'DECLINED' && x.value.toLowerCase() === `mailto:${name.toLowerCase()}`);

  function add(part, skip) {
    const startLine = one(part, 'DTSTART');
    const start = readTime(startLine?.value ?? '');
    if (!start || one(part, 'STATUS')?.value.toUpperCase() === 'CANCELLED' || isDeclined(part)) return;
    const instant = (wall) => (start.date ? wall : toInstant({ ...start, wall }, startLine.params));
    const endLine = one(part, 'DTEND');
    const end = readTime(endLine?.value ?? '');
    const given = readDuration(one(part, 'DURATION')?.value ?? '');
    let length = start.date ? DAY : 0;
    if (end) length = (start.date ? end.wall : toInstant(end, endLine.params)) - instant(start.wall);
    else if (given !== null) length = given;
    length = start.date ? Math.max(DAY, Math.round(length / DAY) * DAY) : Math.max(0, length);

    const ruleLine = one(part, 'RRULE');
    const rule = ruleLine && readRule(ruleLine.value);
    let walls = [start.wall];
    if (rule) {
      const { until } = rule;
      const isOver = (wall) => {
        if (!until) return false;
        if (until.date || start.date) return Math.floor(wall / DAY) > Math.floor(until.wall / DAY);
        return until.utc ? instant(wall) > until.wall : wall > until.wall;
      };
      walls = repeat(start.wall, rule, first - length - 2 * DAY, last + 2 * DAY, isOver);
    }
    const starts = new Set(walls.map(instant));
    for (const line of all(part, 'RDATE')) {
      for (const value of line.value.split(',')) {
        const time = readTime(value.split('/')[0]);
        if (time) starts.add(start.date ? Math.floor(time.wall / DAY) * DAY : toInstant(time, line.params));
      }
    }

    let detail = null;
    for (const at of starts) {
      if (start.date ? at > last || at + length <= first : skipByTime(at, at + length)) continue;
      if (skip.has(start.date ? dayOf(at) : at) || (!start.date && skip.has(toDay(new Date(at))))) continue;
      if (events.length >= MAX_EVENTS) return;
      if (detail === null) {
        const [place, about] = [textOf(part, 'LOCATION'), tidy(textOf(part, 'DESCRIPTION'))];
        const found = MEETINGS.exec(`${place}\n${about}`)?.[0];
        detail = details.push({
          title: textOf(part, 'SUMMARY').replace(/\s+/g, ' ').slice(0, 300), place: place.replace(/\s*\n\s*/g, ', ').slice(0, 300), text: about,
          link: webAddress(textOf(part, 'URL')), meeting: webAddress(textOf(part, 'X-GOOGLE-CONFERENCE')) ?? webAddress(found ?? ''),
        }) - 1;
      }
      events.push(start.date ? [detail, dayOf(at), dayOf(at + length - DAY)] : [detail, at, at + length]);
    }
  }
  const [begin, finish] = [new Date(`${from}T00:00`).getTime(), new Date(`${to}T24:00`).getTime()];
  const skipByTime = (start, end) => start >= finish || end < begin || (end === begin && start < begin);

  for (const { main, changed } of series.values()) {
    const skip = new Set(changed.map((part) => keyOf(one(part, 'RECURRENCE-ID'))));
    const newest = main.at(-1);
    if (newest) {
      for (const line of all(newest, 'EXDATE')) line.value.split(',').forEach((value) => skip.add(keyOf(line, value)));
      add(newest, skip);
    }
    const nothing = new Set();
    changed.forEach((part) => add(part, nothing));
  }
  return { name, details, events };
}
