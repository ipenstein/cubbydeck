import { ok } from './helpers.mjs';

globalThis.chrome = { storage: {}, runtime: { getURL: () => '' } }; // only the parser is tested here
const { parse } = await import('../lib/timers.js');

const now = new Date(2026, 4, 13, 14, 20, 30).getTime();
const at = (day, hour, minute) => new Date(2026, 4, day, hour, minute).getTime();
const check = (text, end, name = '', clock = false) => {
  const x = parse(text, now);
  ok(x?.end === end && x.name === name && x.clock === clock, `"${text}"`, JSON.stringify(x));
};
const MIN = 60000;
check('10', now + 10 * MIN);
check(' 4 Tee ', now + 4 * MIN, 'Tee');
check('4 Minuten Tee', now + 4 * MIN, 'Tee');
check('5min', now + 5 * MIN);
check('5 Min. Nudeln  al dente', now + 5 * MIN, 'Nudeln al dente');
check('5 Mails lesen', now + 5 * MIN, 'Mails lesen');
check('5 Stollen', now + 5 * MIN, 'Stollen');
check('5 Hosen', now + 5 * MIN, 'Hosen');
check('1,5', now + 1.5 * MIN);
check('45 s', now + 45000);
check('1h 30', now + 90 * MIN);
check('1h30m Kuchen', now + 90 * MIN, 'Kuchen');
check('2 Stunden Akku', now + 120 * MIN, 'Akku');
check('16:30 Losgehen', at(13, 16, 30), 'Losgehen', true);
check('16.30 Uhr', at(13, 16, 30), '', true);
check('17 Uhr Anruf', at(13, 17, 0), 'Anruf', true);
check('4:45 pm call', at(13, 16, 45), 'call', true);
check('4 pm', at(13, 16, 0), '', true);
check('12 am', at(14, 0, 0), '', true);
check('8:15', at(14, 8, 15), '', true);
for (const text of ['', 'Tee', '0', '25:00', '12:75', '-5', '2000', '30 Uhr']) ok(parse(text, now) === null, `refuses "${text}"`, JSON.stringify(parse(text, now)));
