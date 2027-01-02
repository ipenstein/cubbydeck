/*
 * Schedule and stock of the medication widget, without any UI. Days are strings like "2026-12-26".
 *
 * data.times   [{ id, label, time }]            when something is taken, "time" is "HH:MM"
 * data.meds    [{ id, name, unit, rhythm, ... }] see normalizeMed()
 * data.log     { day: { "<medId>|<timeId>": { dose, used } } }
 *              dose 0 means skipped, "used" is what was taken from the stock
 */
import { addDays, daysBetween, isDay, toDate, toDay } from './days.js';

export const UNITS = ['tablet', 'capsule', 'drop', 'ml', 'spray', 'injection', 'unit', 'piece'];
export const RHYTHMS = ['daily', 'weekdays', 'interval', 'needed'];
export const KEEP_DAYS = 90;
const CATCH_UP_DAYS = 7;
const MAX_RANGE = 730;

/* ---------- Numbers ---------- */

export const round = (n) => Math.round(n * 1000) / 1000;
const FRACTIONS = { '¼': 0.25, '½': 0.5, '¾': 0.75 };

/** Reads "2", "0,5", "1½" or "1/2". Returns NaN for anything else, null if empty. */
export function parseAmount(text) {
  const value = text.trim().replace(',', '.');
  if (!value) return null;
  const quotient = value.match(/^(\d+)\s*\/\s*([1-9]\d*)$/);
  if (quotient) return round(quotient[1] / quotient[2]);
  const mixed = value.match(/^(\d*)\s*([¼½¾])$/);
  if (mixed) return Number(mixed[1] || 0) + FRACTIONS[mixed[2]];
  return /^\d+(\.\d+)?$/.test(value) ? round(Number(value)) : NaN;
}

export function formatAmount(n, lang) {
  const whole = Math.floor(n);
  const sign = Object.keys(FRACTIONS).find((s) => FRACTIONS[s] === round(n - whole));
  const number = (x) => new Intl.NumberFormat(lang, { maximumFractionDigits: 3 }).format(x);
  return sign ? `${whole ? number(whole) : ''}${sign}` : number(n);
}

/* ---------- Stored data ---------- */

const amount = (value, fallback) => (Number.isFinite(value) && value >= 0 ? round(value) : fallback);

export function normalizeMed(raw, times, today) {
  const doses = {};
  for (const { id } of times) {
    const dose = amount(raw.doses?.[id], 0);
    if (dose) doses[id] = dose;
  }
  const start = isDay(raw.start) ? raw.start : today;
  return {
    id: raw.id,
    name: String(raw.name ?? ''),
    unit: UNITS.includes(raw.unit) ? raw.unit : 'tablet',
    rhythm: RHYTHMS.includes(raw.rhythm) ? raw.rhythm : 'daily',
    weekdays: Array.isArray(raw.weekdays) ? raw.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [],
    every: Number.isInteger(raw.every) && raw.every > 0 ? raw.every : 1,
    start,
    end: isDay(raw.end) ? raw.end : null,
    since: isDay(raw.since) ? raw.since : today, // the current schedule applies from this day on
    doses,
    neededDose: amount(raw.neededDose, 1) || 1,
    track: raw.track === true,
    stock: amount(raw.stock, 0),
    pack: amount(raw.pack, 0),
    warnDays: amount(raw.warnDays, 14),
    warnStock: amount(raw.warnStock, 5),
  };
}

export function normalizeData(raw, today, defaultTimes) {
  const validTimes = Array.isArray(raw?.times)
    ? raw.times.filter((x) => typeof x?.id === 'string' && /^\d\d:\d\d$/.test(x.time)) : [];
  const times = (validTimes.length ? validTimes : defaultTimes)
    .map(({ id, label, time }) => ({ id, label: String(label ?? ''), time }))
    .sort((a, b) => a.time.localeCompare(b.time));
  const meds = (Array.isArray(raw?.meds) ? raw.meds : [])
    .filter((m) => typeof m?.id === 'string').map((m) => normalizeMed(m, times, today));
  const log = {};
  const oldest = addDays(today, -KEEP_DAYS);
  for (const [day, entries] of Object.entries(raw?.log ?? {})) {
    if (!isDay(day) || day < oldest) continue;
    const valid = Object.entries(entries ?? {}).filter(([, e]) => amount(e?.dose, null) !== null);
    if (valid.length) log[day] = Object.fromEntries(valid.map(([k, e]) => [k, { dose: e.dose, used: amount(e.used, 0) }]));
  }
  return { times, meds, log, consent: Number(raw?.consent) || null };
}

/* ---------- Schedule ---------- */

function isPlanned(med, day) {
  if (med.rhythm === 'needed' || day < med.start || day < med.since || (med.end && day > med.end)) return false;
  if (med.rhythm === 'weekdays') return med.weekdays.includes(toDate(day).getDay());
  if (med.rhythm === 'interval') return daysBetween(med.start, day) % med.every === 0;
  return true;
}

export const intakeKey = (medId, timeId) => `${medId}|${timeId}`;

/** What is planned or was recorded on a day: [{ time, intakes: [{ med, key, dose, entry }] }] */
export function dayPlan({ times, meds, log }, day) {
  return times.map((time) => ({
    time,
    intakes: meds.flatMap((med) => {
      const key = intakeKey(med.id, time.id);
      const entry = log[day]?.[key];
      const dose = isPlanned(med, day) ? med.doses[time.id] : undefined;
      return entry || dose ? [{ med, key, dose: entry?.dose || dose || 0, entry }] : [];
    }),
  })).filter((group) => group.intakes.length);
}

const openIntakes = (data, day) => dayPlan(data, day).flatMap((g) => g.intakes).filter((i) => !i.entry);

/** Latest of the past days with intakes that are neither taken nor skipped. */
export function openPastDay(data, today) {
  for (let i = 1; i <= CATCH_UP_DAYS; i++) {
    const day = addDays(today, -i);
    const count = openIntakes(data, day).length;
    if (count) return { day, count };
  }
  return null;
}

export const neededToday = ({ log }, med, day) =>
  Object.keys(log[day] ?? {}).filter((key) => key.startsWith(intakeKey(med.id, 'needed-')));

/** Intakes of what is only taken when needed, latest first: [{ day, at, dose }]. "at" is null if it was added on a later day. */
export function neededHistory(data, med, until) {
  return Object.keys(data.log).filter((day) => day <= until).sort().reverse().flatMap((day) => neededToday(data, med, day)
    .map((key) => {
      const at = new Date(Number(key.split('|needed-')[1]));
      return { day, at: toDay(at) === day ? at : null, dose: data.log[day][key].dose };
    })
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0)));
}

/** Next day with an open intake, or null. */
export function nextDay(data, med, today) {
  for (let i = 0; i <= MAX_RANGE; i++) {
    const day = addDays(today, i);
    if (openIntakes({ ...data, meds: [med] }, day).length) return day;
  }
  return null;
}

/**
 * How long the stock lasts: { days, until }. "days" counts from today, "until" is the last covered day.
 * null if there is nothing to calculate, days = Infinity if the stock outlasts the schedule.
 */
export function stockRange(data, med, today) {
  if (!med.track || med.rhythm === 'needed' || !Object.keys(med.doses).length) return null;
  let left = med.stock;
  for (let i = 0; i <= MAX_RANGE; i++) {
    const day = addDays(today, i);
    left -= openIntakes({ ...data, meds: [med] }, day).reduce((sum, x) => sum + x.dose, 0);
    if (left < -0.0005) return { days: i, until: addDays(day, -1) };
  }
  return { days: Infinity, until: null };
}

export function isLow(data, med, today) {
  if (!med.track) return false;
  if (med.rhythm === 'needed') return med.stock < med.warnStock;
  const range = stockRange(data, med, today);
  return range !== null && range.days < med.warnDays;
}

/** Lasts for three days at most. What is only needed at times has no such range, there it's empty. */
export function isUrgent(data, med, today) {
  return med.stock <= 0 || (stockRange(data, med, today)?.days ?? Infinity) <= 3;
}

/* ---------- Changes ---------- */

/** Records an intake. Dose 0 records it as skipped. */
export function record(data, day, medId, key, dose) {
  clear(data, day, key);
  const med = data.meds.find((m) => m.id === medId);
  if (!med) return;
  const used = med.track ? Math.min(dose, med.stock) : 0;
  med.stock = round(med.stock - used);
  (data.log[day] ??= {})[key] = { dose, used };
}

/** Removes a record and returns what it took to the stock. */
export function clear(data, day, key) {
  const entry = data.log[day]?.[key];
  if (!entry) return;
  const med = data.meds.find((m) => m.id === key.split('|')[0]);
  if (med) med.stock = round(med.stock + entry.used);
  delete data.log[day][key];
}

const schedule = (m) => JSON.stringify([m.rhythm, m.weekdays, m.every, m.start, m.end, m.doses]);

/** Adds or replaces a medication. A new schedule applies from today and leaves past days alone. */
export function saveMed(data, med, today) {
  const next = normalizeMed(med, data.times, today);
  const index = data.meds.findIndex((m) => m.id === med.id);
  if (index < 0) {
    data.meds.push({ ...next, since: today });
  } else {
    if (schedule(next) !== schedule(data.meds[index])) next.since = today;
    data.meds[index] = next;
  }
}
