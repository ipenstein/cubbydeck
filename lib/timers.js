/*
 * Timers of the clock widget, without any UI. All tabs show the same ones. They are kept encrypted in "timers" in the
 * storage: { list: [{ id, name, clock, start, end, over }] }, times in ms.
 *
 * clock  true if a time of day was given instead of a duration
 * over   the time is up, the timer waits for the user
 */
import { readCache, writeCache } from './vault.js';

const KEY = 'timers';
export const MORE = 5; // minutes to add
export const NAME_LENGTH = 60;
const MAX = 20;
const LONGEST = 24 * 3600000;

/* ---------- What the user types ---------- */

const HOURS = 'h|hrs?|hours?|std|stunden?';
const MINUTES = 'm|mins?|minutes?|minuten?';
const SECONDS = 's|secs?|seconds?|sek|sekunden?';
const REST = '(?:\\s+(.*))?$';
const pattern = (source) => new RegExp(`^${source}${REST}`, 'is');
const CLOCK = pattern('(\\d{1,2})[:.](\\d{2})\\s*(am|pm|uhr)?\\.?');
const HOUR = pattern('(\\d{1,2})\\s*(am|pm|uhr)\\.?');
const LONG = pattern(`(\\d{1,2})\\s*(?:${HOURS})(?![a-zäöü])\\.?\\s*(?:(\\d{1,2})\\s*(?:(?:${MINUTES})\\b\\.?)?)?`);
const SHORT = pattern(`(\\d{1,4}(?:[.,]\\d)?)\\s*(?:(${MINUTES})|(${SECONDS}))?\\b\\.?`);

/** The next moment with this time of day. */
function nextAt(hour, minute, half, now) {
  let h = hour;
  if (/pm/i.test(half ?? '') && h < 12) h += 12;
  if (/am/i.test(half ?? '') && h === 12) h = 0;
  if (h > 23 || minute > 59) return null;
  const date = new Date(now);
  date.setHours(h, minute, 0, 0);
  if (date.getTime() <= now) date.setDate(date.getDate() + 1);
  return date.getTime();
}

/** "10", "4 Tee", "1h 30", "45 s", "16:30 Losgehen" or "4 pm" as { name, clock, start, end }, null if it is none of them. */
export function parse(text, now = Date.now()) {
  const input = text.trim();
  const make = (end, name, clock) => (end === null || end <= now || end - now > LONGEST ? null
    : { name: (name ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_LENGTH), clock, start: now, end });
  let m = CLOCK.exec(input);
  if (m) return make(nextAt(Number(m[1]), Number(m[2]), m[3], now), m[4], true);
  m = HOUR.exec(input);
  if (m) return make(nextAt(Number(m[1]), 0, m[2], now), m[3], true);
  m = LONG.exec(input);
  if (m) return make(now + Number(m[1]) * 3600000 + Number(m[2] ?? 0) * 60000, m[3], false);
  m = SHORT.exec(input);
  if (m) return make(now + Math.round(Number(m[1].replace(',', '.')) * (m[3] ? 1000 : 60000)), m[4], false);
  return null;
}

/* ---------- Storage ---------- */

const listOf = (content) => (Array.isArray(content?.list) ? content.list : [])
  .filter((x) => typeof x?.id === 'string' && Number.isFinite(x.start) && Number.isFinite(x.end))
  .map(({ id, name, clock, start, end, over }) => ({ id, name: String(name ?? ''), clock: clock === true, start, end, over: over === true }))
  .sort((a, b) => a.end - b.end);

export const read = async () => listOf(await readCache(KEY));

/** Changes the stored timers with fn(list), which may return a new list. The lock covers all tabs and the background. */
export const change = (fn) => navigator.locks.request(KEY, async () => {
  const list = await read();
  const before = JSON.stringify(list);
  const next = listOf({ list: fn(list) ?? list }).slice(0, MAX);
  if (JSON.stringify(next) !== before) await writeCache(KEY, { list: next });
  return next;
});

export const add = (timer) => change((list) => [...list, { ...timer, id: crypto.randomUUID(), over: false }]);
export const remove = (id) => change((list) => list.filter((x) => x.id !== id));
/** Goes on for some minutes, from now on if the time is already up. */
export const extend = (id, now = Date.now()) => change((list) => {
  const timer = list.find((x) => x.id === id);
  if (!timer) return;
  if (timer.over) Object.assign(timer, { start: now, end: now, clock: false, over: false });
  timer.end += MORE * 60000;
});
/** Marks those whose time is up. Whoever notices first does it, and the background then rings. */
export const finish = (now = Date.now()) => change((list) => { for (const x of list) if (x.end <= now) x.over = true; });

/** Calls fn(list) after every change. Returns a function that stops it. */
export function onChange(fn) {
  const listener = async (changes, area) => { if (area === 'local' && changes[KEY]) fn(await read()); };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

/* ---------- Background ---------- */

const ALARM = 'timer-next';
const PREFIX = 'timer-';
const t = (key, ...subs) => chrome.i18n.getMessage(key, subs.map(String));

/** Rings and notifies. Has to be called right at the start of background.js. ring(): plays the bell. */
export function startTimers(ring) {
  const report = (error) => console.warn('Timers:', error.message);
  const shown = async () => Object.keys(await chrome.notifications.getAll()).filter((id) => id.startsWith(PREFIX));

  /** Brings notifications and the alarm in line with the timers. */
  const update = () => navigator.locks.request('timers-background', async () => {
    const list = await read();
    const next = list.find((x) => !x.over);
    if (next) await chrome.alarms.create(ALARM, { when: next.end });
    else await chrome.alarms.clear(ALARM);

    const { rung = [] } = await chrome.storage.session.get('rung'); // each rings once, but again after it was extended
    const over = list.filter((x) => x.over);
    const fresh = over.filter((x) => !rung.includes(`${x.id} ${x.end}`));
    await chrome.storage.session.set({ rung: over.map((x) => `${x.id} ${x.end}`) });
    for (const id of await shown()) if (!over.some((x) => PREFIX + x.id === id)) await chrome.notifications.clear(id);
    const time = new Intl.DateTimeFormat(chrome.i18n.getUILanguage(), { hour: '2-digit', minute: '2-digit' });
    for (const { id, name, end } of fresh) {
      await chrome.notifications.create(PREFIX + id, {
        type: 'basic', iconUrl: 'icons/128.png', silent: true, requireInteraction: true, title: name || t('timerOver'),
        message: t('timerOverAt', time.format(end)), buttons: [{ title: t('timerMore', MORE) }, { title: t('timerEnd') }],
      });
    }
    if (fresh.length) await ring();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[KEY]) update().catch(report);
  });
  chrome.alarms.onAlarm.addListener(({ name }) => { if (name === ALARM) finish().catch(report); });
  const idOf = (id) => (id.startsWith(PREFIX) ? id.slice(PREFIX.length) : null);
  chrome.notifications.onClicked.addListener((id) => { if (idOf(id)) remove(idOf(id)).catch(report); });
  chrome.notifications.onClosed.addListener((id, byUser) => { if (byUser && idOf(id)) remove(idOf(id)).catch(report); });
  chrome.notifications.onButtonClicked.addListener((id, button) => {
    if (idOf(id)) (button === 0 ? extend(idOf(id)) : remove(idOf(id))).catch(report);
  });
  // Timers that ended while the browser was closed still show up, only later.
  const restart = () => finish().then(update).catch(report);
  chrome.runtime.onStartup.addListener(restart);
  chrome.runtime.onInstalled.addListener(restart);
}
