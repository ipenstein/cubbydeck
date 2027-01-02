import * as days from '../lib/days.js';
import * as m from '../lib/medication.js';
const eq = (a, b, n) => {
  const x = JSON.stringify(a) === JSON.stringify(b);
  console.log((x ? 'ok   ' : 'FAIL ') + n, x ? '' : JSON.stringify(a) + ' != ' + JSON.stringify(b));
  if (!x) process.exitCode = 1;
};
const T = '2026-12-26'; // Samstag
const times = [
  { id: 'a', label: '', time: '07:00' },
  { id: 'b', label: '', time: '07:30' },
];
const mk = (o, log = {}) =>
  m.normalizeData(
    { times, meds: [{ id: 'x', name: 'X', start: '2026-01-01', since: '2026-01-01', track: true, ...o }], log },
    T,
    times,
  );
const rng = (o, log) => {
  const d = mk(o, log);
  return m.stockRange(d, d.meds[0], T);
};
eq(
  ['2', '0,5', '1½', '½', '1/2', '0.25', '', 'abc', '-1', '1/0'].map(m.parseAmount),
  [2, 0.5, 1.5, 0.5, 0.5, 0.25, null, NaN, NaN, NaN],
  'parse',
);
eq(
  [0.5, 1.5, 2, 0, 0.333, 0.25].map((n) => m.formatAmount(n, 'de')),
  ['½', '1½', '2', '0', '0,333', '¼'],
  'format',
);
eq(rng({ doses: { a: 1 }, stock: 10 }), { days: 10, until: '2027-01-04' }, 'daily 10 -> 10 days, over new year');
eq(rng({ doses: { a: 1, b: 0.5 }, stock: 3 }), { days: 2, until: '2026-12-27' }, '1½ per day');
eq(
  rng({ doses: { a: 1 }, stock: 10 }, { [T]: { 'x|a': { dose: 1, used: 1 } } }),
  { days: 11, until: '2027-01-05' },
  'today already taken',
);
eq(rng({ doses: { a: 1 }, stock: 0 }), { days: 0, until: '2026-12-25' }, 'empty');
eq(rng({ doses: { a: 0.1 }, stock: 0.3 }), { days: 3, until: '2026-12-28' }, 'rounding');
eq(
  rng({ rhythm: 'weekdays', weekdays: [1], doses: { a: 1 }, stock: 2 }),
  { days: 16, until: '2027-01-10' },
  'weekly: 28.12., 4.1., missing 11.1.',
);
eq(
  rng({ rhythm: 'interval', every: 14, start: '2026-12-20', doses: { a: 1 }, stock: 1 }),
  { days: 22, until: '2027-01-16' },
  'every 14 days: 3.1. ok, 17.1. missing',
);
eq(rng({ doses: { a: 1 }, end: '2026-12-30', stock: 5 }).days, Infinity === 1 ? 0 : null, 'outlasts course (Infinity)');
const w = mk({ rhythm: 'weekdays', weekdays: [1], doses: { a: 1 }, stock: 2 });
eq(m.nextDay(w, w.meds[0], T), '2026-12-28', 'next monday');
// Sommerzeitwechsel
const dst = mk({ rhythm: 'interval', every: 7, start: '2026-03-25', since: '2026-01-01', doses: { a: 1 } });
eq(
  [
    m.dayPlan(dst, '2026-04-01').length,
    m.dayPlan(dst, '2026-03-31').length,
    days.addDays('2026-10-25', 1),
    days.addDays('2026-03-28', 1),
  ],
  [1, 0, '2026-10-26', '2026-03-29'],
  'dst',
);
let d = mk({ doses: { a: 1 }, stock: 0.5 });
m.record(d, T, 'x', 'x|a', 1);
eq(d.meds[0].stock, 0, 'never below 0');
m.clear(d, T, 'x|a');
eq(d.meds[0].stock, 0.5, 'undo restores exactly');
d = mk({ doses: { a: 1 }, stock: 5 });
m.record(d, T, 'x', 'x|a', 1);
m.record(d, T, 'x', 'x|a', 1);
eq(d.meds[0].stock, 4, 'recording twice counts once');
d = mk({ doses: { a: 1 }, stock: 5, track: false });
m.record(d, T, 'x', 'x|a', 1);
eq([d.meds[0].stock, m.isLow(d, d.meds[0], T)], [5, false], 'untracked');
eq([9, 4, 3, 2, 0].map((stock) => { const x = mk({ doses: { a: 1 }, stock }); return m.isUrgent(x, x.meds[0], T); }), [false, false, true, true, true], 'urgent in the last three days');
eq([1, 0].map((stock) => { const x = mk({ rhythm: 'needed', doses: {}, stock }); return m.isUrgent(x, x.meds[0], T); }), [false, true], 'as needed: only when empty');
d = mk({ rhythm: 'needed', doses: {} });
{
  const at = (day, hour) => new Date(`${day}T${hour}:30:00`).getTime();
  m.record(d, '2026-12-24', 'x', `x|needed-${at(T, '07')}`, 1); // added later
  m.record(d, T, 'x', `x|needed-${at(T, '06')}`, 1);
  m.record(d, T, 'x', `x|needed-${at(T, '08')}`, 2);
  const short = (until) => m.neededHistory(d, d.meds[0], until).map((x) => [x.day, x.at?.getHours() ?? null, x.dose]);
  eq(short(T), [[T, 8, 2], [T, 6, 1], ['2026-12-24', null, 1]], 'history of what is taken when needed');
  eq(short('2026-12-25'), [['2026-12-24', null, 1]], 'history up to a day');
}
d = mk({ doses: { a: 1 } });
eq(m.openPastDay(d, T), { day: '2026-12-25', count: 1 }, 'past open');
m.record(d, '2026-12-25', 'x', 'x|a', 0);
eq(m.openPastDay(d, T).day, '2026-12-24', 'skipped is settled');
m.saveMed(d, { ...d.meds[0], doses: { a: 1, b: 1 } }, T);
eq([m.openPastDay(d, T), d.meds[0].since], [null, T], 'new schedule leaves past alone');
m.saveMed(d, { ...d.meds[0], name: 'Y', since: '2026-12-01' }, T);
eq(d.meds[0].since, '2026-12-01', 'rename keeps schedule start');
eq(
  m.normalizeData(
    {
      meds: [null, { id: 1 }, { id: 'q', doses: { a: 'x' }, stock: -3 }],
      log: { bad: {}, '2020-01-01': { 'q|a': { dose: 1 } }, [T]: { 'q|a': { dose: '1' } } },
      times: 'x',
    },
    T,
    times,
  ).log,
  {},
  'broken data survives',
);
