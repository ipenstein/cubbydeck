import { ok } from './helpers.mjs';
import * as p from '../lib/pomodoro.js';
import { makeSound } from '../lib/sounds.js';

const MINUTE = 60000;
const fresh = (plan) => p.normalize({ plan });
const same = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), name, `${JSON.stringify(a)} != ${JSON.stringify(b)}`);

let s = fresh();
same([p.timeLeft(s), s.phase, s.round], [25 * MINUTE, 'focus', 1], 'starts with a full focus time');
p.start(s, 1000);
same(p.timeLeft(s, 1000 + MINUTE), 24 * MINUTE, 'counts down');
p.pause(s, 1000 + MINUTE);
same([p.timeLeft(s, 9e9), s.endsAt], [24 * MINUTE, null], 'pause keeps the rest');
p.start(s, 5e6);
same(s.endsAt, 5e6 + 24 * MINUTE, 'resumes');
p.finish(s, 5e6);
same(s.phase, 'focus', 'does not finish early');
p.finish(s, s.endsAt);
same([s.phase, s.endsAt, s.finished.phase], ['short', null, 'focus'], 'break waits for the user');
const { finished } = s;
p.finish(s, 9e9);
ok(s.finished === finished, 'finishing twice does nothing');

s = fresh({ auto: true });
const phases = [];
p.start(s, 0);
for (let i = 0; i < 9; i++) {
  phases.push(`${s.phase}${s.round}`);
  p.finish(s, s.endsAt);
}
same(phases, ['focus1', 'short1', 'focus2', 'short2', 'focus3', 'short3', 'focus4', 'long4', 'focus1'], 'whole cycle by itself');

s = fresh({ rounds: 1 });
p.next(s);
same([s.phase, s.endsAt], ['long', null], 'one round leads to the long break, skipping does not start');
s = p.normalize({ sound: 'rain', phase: 'short', endsAt: 1 });
same(p.audibleSound(s), null, 'quiet during a break');
s.plan.quietBreaks = false;
same(p.audibleSound(s), 'rain', 'unless switched off');
s = p.normalize({ sound: 'rain', phase: 'short' });
same(p.audibleSound(s), 'rain', 'audible without a running timer');
s = p.normalize({ sound: 'sea' });
const heard = [p.audibleSound(s)];
for (const action of [p.start, p.pause, p.start, p.reset, p.start, p.next]) {
  action(s);
  heard.push(p.audibleSound(s));
}
same(heard, ['sea', 'sea', null, 'sea', null, 'sea', null], 'sound stops and starts with the timer');
p.toggleSound(s, 'sea');
same(p.audibleSound(s), 'sea', 'choosing a silenced sound turns it on again');
p.toggleSound(s, 'sea');
same(s.sound, null, 'and once more turns it off');
same(p.normalize({ phase: 'x', sound: '../a', volume: 7, endsAt: 'a' }).phase, 'focus', 'broken data survives');

for (const name of p.SOUNDS) {
  const [left, right] = makeSound(name, 24000);
  const rms = Math.sqrt(left.reduce((sum, x) => sum + x * x, 0) / left.length);
  const peak = left.reduce((max, x) => Math.max(max, Math.abs(x)), 0);
  const biggest = left.reduce((max, x, i) => (i ? Math.max(max, Math.abs(x - left[i - 1])) : 0), 0);
  ok(rms > 0.08 && rms < 0.14 && peak < 0.9 && !left.some(Number.isNaN), `${name}: level`, `${rms} ${peak}`);
  ok(Math.abs(left[0] - left.at(-1)) <= biggest, `${name}: no jump where the loop starts again`);
  ok(left.some((x, i) => Math.abs(x - right[i]) > 0.01), `${name}: stereo`);
}
