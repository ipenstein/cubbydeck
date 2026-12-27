/*
 * Data of the habits widget, without any UI. Days are strings, see days.js.
 *
 * data.habits  [{ id, name, rhythm, weekdays, times }]   "times" is the goal per week if rhythm is "weekly"
 * data.log     { day: [habitId] }                        what was done on a day
 */
import { addDays, isDay, toDate } from './days.js';

export const RHYTHMS = ['daily', 'weekdays', 'weekly'];
export const KEEP_WEEKS = 52;

const normalizeHabit = (raw) => ({
  id: raw.id,
  name: String(raw.name ?? ''),
  rhythm: RHYTHMS.includes(raw.rhythm) ? raw.rhythm : 'daily',
  weekdays: Array.isArray(raw.weekdays) ? raw.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [],
  times: Number.isInteger(raw.times) && raw.times >= 1 && raw.times <= 7 ? raw.times : 3,
});

export function normalizeData(raw, today) {
  const habits = (Array.isArray(raw?.habits) ? raw.habits : []).filter((x) => typeof x?.id === 'string').map(normalizeHabit);
  const known = new Set(habits.map((x) => x.id));
  const oldest = addDays(today, -7 * (KEEP_WEEKS + 1));
  const log = {};
  for (const [day, ids] of Object.entries(raw?.log ?? {})) {
    if (!isDay(day) || day < oldest || !Array.isArray(ids)) continue;
    const valid = [...new Set(ids)].filter((id) => known.has(id));
    if (valid.length) log[day] = valid;
  }
  return { habits, log };
}

export const isDone = (data, day, id) => data.log[day]?.includes(id) ?? false;

/** Only habits for certain weekdays have days off. */
export const isDayOff = (habit, day) => habit.rhythm === 'weekdays' && !habit.weekdays.includes(toDate(day).getDay());

export const countDone = (data, days, id) => days.filter((day) => isDone(data, day, id)).length;

export function setDone(data, day, id, done) {
  const others = (data.log[day] ?? []).filter((x) => x !== id);
  if (done) others.push(id);
  if (others.length) data.log[day] = others;
  else delete data.log[day];
}

/** Adds or replaces a habit. */
export function saveHabit(data, habit) {
  const next = normalizeHabit(habit);
  const index = data.habits.findIndex((x) => x.id === next.id);
  if (index < 0) data.habits.push(next);
  else data.habits[index] = next;
}

/** Removes a habit with its history and returns a function that puts both back into newer data. */
export function removeHabit(data, id) {
  const index = data.habits.findIndex((x) => x.id === id);
  if (index < 0) return null;
  const [habit] = data.habits.splice(index, 1);
  const days = Object.keys(data.log).filter((day) => isDone(data, day, id));
  days.forEach((day) => setDone(data, day, id, false));
  return (target) => {
    target.habits.splice(index, 0, habit);
    days.forEach((day) => setDone(target, day, id, true));
  };
}
