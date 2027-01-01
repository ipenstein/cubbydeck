/*
 * Loads calendars from their addresses. Their events are kept encrypted in "calendars" in the storage, shared by all
 * tabs and widgets: { url: { at, name, from, to, details, events } }, see readCalendar() in lib/ical.js.
 */
import { addDays, toDay } from './days.js';
import { readCalendar } from './ical.js';
import { FeedError, load } from './remote.js';
import { readCache, writeCache } from './vault.js';

const FORGET = 14 * 86400000; // ms after which the events of an unused calendar are dropped
const [BEFORE, AFTER] = [62, 400]; // days that are kept around today

/** Address of a calendar as typed, null if it is none. webcal is https with another name. */
export function calendarAddress(text) {
  const address = text.trim().replace(/^webcals?:\/\//i, 'https://');
  return /^https?:\/\/[^\s]+$/i.test(address) && URL.canParse(address) ? new URL(address).href : null;
}

export async function loadCalendar(url) {
  const today = toDay(new Date());
  const [from, to] = [addDays(today, -BEFORE), addDays(today, AFTER)];
  const calendar = readCalendar((await load(url)).text, from, to);
  if (!calendar) throw new FeedError('calendarNone');
  return { at: Date.now(), from, to, ...calendar };
}

export const readKept = () => readCache('calendars');
const write = (fn) => navigator.locks.request('calendars', async () => {
  const kept = await readKept();
  fn(kept);
  await writeCache('calendars', Object.fromEntries(Object.entries(kept).filter(([, x]) => Date.now() - x.at < FORGET)));
});
export const keep = (loaded) => write((kept) => Object.assign(kept, loaded));
export const forget = (urls) => write((kept) => { for (const url of urls) delete kept[url]; });

/** Loads all calendars older than maxAge. Returns { url: message key } for those that failed, which keep their events. */
export async function refresh(urls, maxAge) {
  // The lock makes tabs wait for each other, the second one then finds everything fresh.
  return navigator.locks.request('calendars-refresh', async () => {
    const kept = await readKept();
    const due = urls.filter((url) => !(Math.abs(Date.now() - (kept[url]?.at ?? 0)) < maxAge));
    const [errors, loaded] = [{}, {}];
    await Promise.all(due.map(async (url) => {
      try {
        loaded[url] = await loadCalendar(url);
      } catch (error) {
        if (!(error instanceof FeedError)) console.error(error);
        errors[url] = error instanceof FeedError ? error.message : 'feedUnreachable';
      }
    }));
    if (Object.keys(loaded).length) await keep(loaded);
    return errors;
  });
}

/** One event with everything about it, see byDay(). */
function eventOf(calendar, index, start, end) {
  const whole = typeof start === 'string';
  const first = whole ? start : toDay(new Date(start));
  // An event until midnight doesn't belong to the next day.
  const last = whole ? end : toDay(new Date(Math.max(start, end - 1)));
  return { ...calendar.kept.details[index], start, end, whole, first, last, calendar };
}

/** Events that aren't over yet, each series only with its next one. calendars: as for byDay() */
export function upcoming(calendars, now = Date.now()) {
  const next = new Map();
  const beginning = ({ whole, start, first }) => (whole ? new Date(`${first}T00:00`).getTime() : start);
  for (const calendar of calendars) {
    for (const [index, start, end] of calendar.kept?.events ?? []) {
      if (typeof end === 'string' ? end < toDay(new Date(now)) : end < now) continue;
      const event = eventOf(calendar, index, start, end);
      event.at = beginning(event);
      const key = [calendar.url, event.title, event.place].join('\n');
      if (!(next.get(key)?.at <= event.at)) next.set(key, event);
    }
  }
  return [...next.values()];
}

/**
 * Events per day: Map(day -> [{ ...detail, start, end, whole, first, last, calendar }]), events of whole days first.
 * first and last are the days of an event, it is listed on each of them. calendars: [{ kept, ...anything }]
 */
export function byDay(calendars, from, to) {
  const days = new Map();
  for (const calendar of calendars) {
    for (const [index, start, end] of calendar.kept?.events ?? []) {
      const event = eventOf(calendar, index, start, end);
      const { first, last } = event;
      if (first > to || last < from) continue;
      for (let day = first < from ? from : first; day <= last && day <= to; day = addDays(day, 1)) {
        if (!days.has(day)) days.set(day, []);
        days.get(day).push(event);
      }
    }
  }
  const order = (event, day) => (event.whole || event.first < day ? 0 : event.start);
  for (const [day, events] of days) events.sort((a, b) => order(a, day) - order(b, day) || a.title.localeCompare(b.title));
  return days;
}

/** Page of the provider that shows a day and lets the user change it. Only known for Google. */
export function pageOf(url, day) {
  if (new URL(url).hostname !== 'calendar.google.com') return null;
  return `https://calendar.google.com/calendar/r/day/${day.split('-').map(Number).join('/')}`;
}
