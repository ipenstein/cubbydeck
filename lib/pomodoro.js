/*
 * State of the pomodoro timer and its ambient sound, without any UI. There is one timer for the whole browser:
 * all tabs show it, background.js rings when it ends and keeps the sound playing.
 *
 * phase      'focus', 'short' or 'long' (breaks)
 * round      1 to plan.rounds, a long break follows the last one
 * endsAt     time in ms when the phase ends, null while the timer isn't running
 * remaining  ms left while paused, null if the phase hasn't been started
 * sound      chosen ambient sound or null
 * muted      true if the sound stopped together with the timer, it comes back when the timer goes on
 * finished   { phase, at } of the last phase that ran to its end
 * plan       durations in minutes and options, copied from the widget with every action
 */
const KEY = 'pomodoro';
export const SOUNDS = ['rain', 'sea', 'stream', 'forest', 'wind', 'fire', 'cafe', 'noise'];
export const DEFAULT_PLAN = { focus: 25, short: 5, long: 15, rounds: 4, auto: false, quietBreaks: true };

const number = (value, fallback) => (Number.isFinite(value) ? value : fallback);

export function normalize(raw) {
  const plan = { ...DEFAULT_PLAN, ...raw?.plan };
  return {
    phase: ['focus', 'short', 'long'].includes(raw?.phase) ? raw.phase : 'focus',
    round: number(raw?.round, 1),
    endsAt: number(raw?.endsAt, null),
    remaining: number(raw?.remaining, null),
    finished: raw?.finished ?? null,
    plan,
    sound: SOUNDS.includes(raw?.sound) ? raw.sound : null,
    muted: raw?.muted === true,
    volume: Math.min(Math.max(number(raw?.volume, 0.5), 0), 1),
  };
}

export const duration = (state) => state.plan[state.phase] * 60000;

/** ms until the current phase ends. */
export const timeLeft = (state, now = Date.now()) =>
  (state.endsAt === null ? state.remaining ?? duration(state) : Math.max(0, state.endsAt - now));

/** Sound to be heard now, or null. */
export function audibleSound({ sound, muted, phase, endsAt, plan }) {
  if (muted) return null;
  const inBreak = endsAt !== null && phase !== 'focus';
  return inBreak && plan.quietBreaks ? null : sound;
}

/* ---------- Actions: change the state in place ---------- */

export function start(state, now = Date.now()) {
  if (state.endsAt !== null) return;
  state.endsAt = now + timeLeft(state, now);
  state.remaining = null;
  state.muted = false;
}

export function pause(state, now = Date.now()) {
  if (state.endsAt === null) return;
  state.remaining = timeLeft(state, now);
  state.endsAt = null;
  state.muted = true;
}

/** Goes to the next phase. It starts by itself if the plan says so and the timer was running. */
export function next(state, now = Date.now()) {
  const running = state.endsAt !== null;
  if (state.phase === 'focus') {
    state.phase = state.round >= state.plan.rounds ? 'long' : 'short';
  } else {
    state.round = state.phase === 'long' ? 1 : state.round + 1;
    state.phase = 'focus';
  }
  state.endsAt = null;
  state.remaining = null;
  if (!running) return;
  if (state.plan.auto) start(state, now);
  else state.muted = true;
}

export function reset(state) {
  Object.assign(state, { phase: 'focus', round: 1, endsAt: null, remaining: null, muted: true });
}

/** Whether there is nothing to reset. */
export const isFresh = ({ phase, round, endsAt, remaining }) => endsAt === null && remaining === null && phase === 'focus' && round === 1;

/** Turns a sound on, or off if it is to be heard already. Works without the timer, too. */
export function toggleSound(state, name) {
  state.sound = state.sound === name && !state.muted ? null : name;
  state.muted = false;
}

/** Ends the phase if its time is up. Whoever notices first does it, for all others nothing is left to do. */
export function finish(state, now = Date.now()) {
  if (state.endsAt === null || state.endsAt > now) return;
  state.finished = { phase: state.phase, at: now };
  next(state, now);
}

/* ---------- Storage ---------- */

export const read = async () => normalize((await chrome.storage.local.get(KEY))[KEY]);

/** Changes the stored state. The lock covers tabs and the background, so no change gets lost. */
export const change = (fn) => navigator.locks.request(KEY, async () => {
  const state = await read();
  const before = JSON.stringify(state);
  fn(state);
  if (JSON.stringify(state) !== before) await chrome.storage.local.set({ [KEY]: state });
  return state;
});

/** Calls fn(state, previous state) after every change. Returns a function that stops it. */
export function onChange(fn) {
  const listener = (changes, area) => {
    if (area === 'local' && changes[KEY]) fn(normalize(changes[KEY].newValue), normalize(changes[KEY].oldValue));
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
