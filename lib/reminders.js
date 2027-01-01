/*
 * Notifications before the events of calendars, run by background.js. The user turns them on per calendar, "remind" in the
 * content of a calendar widget holds the minutes. An alarm wakes the background up for the next one. As long as there is
 * something to remind of, calendars are also loaded without an open board, as events can be moved.
 */
import { pageOf, readKept, refresh } from './calendars.js';
import { LockedError, dataKey, open, readCache, writeCache } from './vault.js';

export const MINUTES = [0, 5, 10, 15, 30, 60]; // to choose from, 0 is off
const NEXT = 'calendar-next';
const REFRESH = 'calendar-refresh';
const REFRESH_EVERY = 30; // minutes
const LATE = 5 * 60000; // ms after the beginning until which a missed reminder still helps, e.g. after waking up
const PREFIX = 'event-';
const storage = chrome.storage.local;
const lang = chrome.i18n.getUILanguage();
const t = (key) => chrome.i18n.getMessage(key);

/** Calendars with reminders in all profiles: [{ url, name, remind }]. */
async function readWanted() {
  const { board } = await storage.get('board');
  const ids = Object.values(board?.widgets ?? {}).filter((w) => w.type === 'calendar').map((w) => w.id);
  if (!ids.length) return [];
  const records = await storage.get(ids.map(dataKey));
  const wanted = new Map(); // two widgets can show the same calendar, the earlier reminder counts
  for (const id of ids) {
    let content;
    try {
      content = await open(id, records[dataKey(id)]);
    } catch (error) {
      if (error instanceof LockedError) continue;
      throw error;
    }
    for (const { url, name, hidden, remind } of Array.isArray(content?.calendars) ? content.calendars : []) {
      if (hidden || !remind || !MINUTES.includes(remind) || wanted.get(url)?.remind >= remind) continue;
      wanted.set(url, { url, name: String(name ?? ''), remind });
    }
  }
  return [...wanted.values()];
}

/**
 * What to remind of now, and when to look again: { due: [{ key, event, start, calendar }], next }. next is null if there
 * is nothing left. Events of whole days have no time to remind of. done: keys of earlier reminders.
 */
export function plan(wanted, kept, done, now = Date.now()) {
  const due = [];
  let next = null;
  for (const calendar of wanted) {
    const { details = [], events = [] } = kept[calendar.url] ?? {};
    for (const [index, start] of events) {
      if (typeof start !== 'number' || start + LATE < now) continue;
      const key = `${start} ${calendar.url} ${details[index].title}`;
      const at = start - calendar.remind * 60000;
      if (at > now) next = Math.min(next ?? Infinity, at);
      else if (!done.includes(key)) due.push({ key, event: details[index], start, calendar });
    }
  }
  return { due: due.sort((a, b) => a.start - b.start), next };
}

const clock = (at) => new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(at);
function whenOf(start, now) {
  const minutes = Math.round((start - now) / 60000);
  const text = new Intl.RelativeTimeFormat(lang, { numeric: minutes ? 'always' : 'auto' }).format(...(minutes === 60 ? [1, 'hour'] : [minutes, minutes ? 'minute' : 'second']));
  return `${text[0].toLocaleUpperCase(lang)}${text.slice(1)}, ${clock(start)}`;
}

async function notify({ event, start, calendar }, now) {
  const id = PREFIX + crypto.randomUUID();
  const day = new Intl.DateTimeFormat('sv').format(start);
  await chrome.storage.session.set({ [id]: { page: pageOf(calendar.url, day) ?? event.link, meeting: event.meeting } });
  await chrome.notifications.create(id, {
    type: 'basic', iconUrl: 'icons/128.png', title: event.title || t('calendarNoTitle'),
    message: [whenOf(start, now), event.place && !/^https?:/.test(event.place) && event.place].filter(Boolean).join('\n'),
    contextMessage: calendar.name,
    ...(event.meeting && { buttons: [{ title: t('calendarJoin') }] }),
  });
}

/** Shows what is due and sets the alarms for the rest. The lock keeps two changes from reminding twice. */
const update = () => navigator.locks.request('calendar-reminders', async () => {
  const wanted = await readWanted();
  if (!wanted.length) {
    await Promise.all([chrome.alarms.clear(NEXT), chrome.alarms.clear(REFRESH)]);
    return;
  }
  if (!await chrome.alarms.get(REFRESH)) await chrome.alarms.create(REFRESH, { periodInMinutes: REFRESH_EVERY });
  const now = Date.now();
  const { done = [] } = await readCache('reminded');
  const { due, next } = plan(wanted, await readKept(), done, now);
  if (due.length) {
    const recent = done.filter((key) => parseInt(key, 10) + LATE > now);
    await writeCache('reminded', { done: [...recent, ...due.map((x) => x.key)] }); // first, so that an error can't repeat them forever
    for (const item of due) await notify(item, now);
  }
  if (next === null) await chrome.alarms.clear(NEXT);
  else await chrome.alarms.create(NEXT, { when: next });
});

const report = (error) => console.warn('Reminders:', error.message);

/** Has to be called right at the start of the background, or it would miss what woke it up. */
export function startReminders() {
  let timer = null;
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => update().catch(report), 300); // widgets often change several things at once
  };
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'local') return;
    if (changes.calendars || changes.board) {
      soon();
      return;
    }
    const ids = Object.keys(changes).filter((name) => name.startsWith(dataKey(''))).map((name) => name.slice(dataKey('').length));
    if (!ids.length) return;
    const { board } = await storage.get('board');
    if (ids.some((id) => board?.widgets?.[id]?.type === 'calendar')) soon();
  });
  chrome.alarms.onAlarm.addListener(async ({ name }) => {
    if (name === NEXT) await update().catch(report);
    if (name === REFRESH) await refresh((await readWanted()).map((x) => x.url), (REFRESH_EVERY - 5) * 60000).catch(report); // a change calls update()
  });
  const openPage = async (id, which) => {
    if (!id.startsWith(PREFIX)) return;
    const { [id]: links } = await chrome.storage.session.get(id);
    await chrome.notifications.clear(id);
    await chrome.storage.session.remove(id);
    await chrome.tabs.create(links?.[which] ? { url: links[which] } : {});
  };
  chrome.notifications.onClicked.addListener((id) => openPage(id, 'page'));
  chrome.notifications.onButtonClicked.addListener((id) => openPage(id, 'meeting'));
  chrome.runtime.onStartup.addListener(soon);
  chrome.runtime.onInstalled.addListener(soon);
}
