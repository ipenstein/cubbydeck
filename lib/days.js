/* Calendar days as strings like "2026-12-26", in local time. */
const pad = (n) => String(n).padStart(2, '0');

export const toDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const toDate = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (day, n) => {
  const date = toDate(day);
  date.setDate(date.getDate() + n);
  return toDay(date);
};
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000); // parsed as UTC
export const isDay = (value) => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && toDay(toDate(value)) === value;

/** The seven days of a week, Monday first. */
export const weekOf = (day) => {
  const monday = addDays(day, -((toDate(day).getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
};
