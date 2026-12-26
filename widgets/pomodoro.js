import { h, t, icon, iconButton } from '../lib/dom.js';
import { guard } from '../lib/ui.js';
import * as pomodoro from '../lib/pomodoro.js';

const SOUND_ICONS = { rain: 'rain', sea: 'waves', noise: 'levels' };
const clock = (ms) => {
  const seconds = Math.ceil(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};

export default {
  type: 'pomodoro',
  label: 'widgetPomodoro',
  icon: 'timer',
  color: 'red',
  header: true,
  fields: [
    { key: 'focus', type: 'number', label: 'pomodoroFocusMinutes', default: 25, min: 1, max: 180 },
    { key: 'short', type: 'number', label: 'pomodoroShortMinutes', default: 5, min: 1, max: 60 },
    { key: 'long', type: 'number', label: 'pomodoroLongMinutes', default: 15, min: 1, max: 120 },
    { key: 'rounds', type: 'number', label: 'pomodoroRounds', default: 4, min: 1, max: 12 },
    { key: 'auto', type: 'checkbox', label: 'pomodoroAuto', default: false },
    { key: 'quietBreaks', type: 'checkbox', label: 'pomodoroQuietBreaks', default: true },
  ],
  async render({ body, config }) {
    let state = await pomodoro.read();

    const act = (fn) => guard(() => pomodoro.change((s) => {
      s.plan = { ...config };
      fn(s);
    }));

    const time = h('div', { class: 'pomodoro-time', role: 'timer' });
    const phase = h('span', { class: 'pomodoro-phase' });
    const rounds = h('span', { class: 'pomodoro-rounds', role: 'img' });
    const bar = h('span', {});
    const toggle = h('button', { type: 'button', class: 'button primary', onclick: () => act((s) => (s.endsAt === null ? pomodoro.start(s) : pomodoro.pause(s))) });
    const skip = iconButton('skip', t('pomodoroSkip'), () => act((s) => pomodoro.next(s)));
    const reset = iconButton('restart', t('pomodoroReset'), () => act(pomodoro.reset));
    const sounds = pomodoro.SOUNDS.map((name) => iconButton(SOUND_ICONS[name], t(`sound_${name}`),
      () => act((s) => pomodoro.toggleSound(s, name)), { dataset: { sound: name } }));
    const volume = h('input', {
      type: 'range', min: 5, max: 100, step: 5, 'aria-label': t('volume'),
      oninput: () => act((s) => { s.volume = volume.valueAsNumber / 100; }),
    });

    body.append(
      h('div', { class: 'pomodoro-head' }, phase, rounds), time, h('div', { class: 'pomodoro-bar' }, bar),
      h('div', { class: 'pomodoro-controls' }, toggle, skip, reset),
      h('div', { class: 'pomodoro-sounds' }, sounds, volume));

    /** The parts that change every second. */
    const paintTime = () => {
      const left = pomodoro.timeLeft(state);
      time.textContent = clock(left);
      bar.style.scale = `${Math.min(1, 1 - left / pomodoro.duration(state))} 1`;
    };
    const paint = () => {
      const running = state.endsAt !== null;
      const label = t(running ? 'pomodoroPause' : state.remaining === null ? 'pomodoroStart' : 'pomodoroResume');
      body.dataset.phase = state.phase;
      phase.textContent = t(`pomodoro_${state.phase}`);
      const done = state.phase === 'focus' ? state.round - 1 : state.round;
      rounds.setAttribute('aria-label', t('pomodoroRoundOf', state.round, state.plan.rounds));
      rounds.replaceChildren(...Array.from({ length: state.plan.rounds }, (_, i) =>
        h('i', { class: i < done ? 'done' : i === done && state.phase === 'focus' ? 'now' : null })));
      toggle.replaceChildren(icon(running ? 'pause' : 'play'), label);
      reset.disabled = !running && state.remaining === null && state.phase === 'focus' && state.round === 1;
      for (const button of sounds) {
        const chosen = button.dataset.sound === state.sound;
        button.setAttribute('aria-pressed', String(chosen && !state.muted));
        button.classList.toggle('waiting', chosen && state.muted); // comes back with the timer
      }
      volume.hidden = !state.sound;
      if (document.activeElement !== volume) volume.value = Math.round(state.volume * 100);
      paintTime();
    };

    // The background ends a phase as well, but alarms may come late. With an open tab it is exact.
    const tick = () => {
      if (state.endsAt === null) return;
      paintTime();
      if (state.endsAt <= Date.now()) guard(() => pomodoro.change((s) => pomodoro.finish(s)));
    };
    const stop = pomodoro.onChange((next) => {
      state = next;
      paint();
    });
    const timer = setInterval(tick, 200);

    // Changed settings apply at once, a running phase keeps its end.
    const { plan } = state;
    if (Object.keys(config).some((key) => config[key] !== plan[key])) state = await pomodoro.change((s) => { s.plan = { ...config }; });
    paint();
    return () => {
      clearInterval(timer);
      stop();
    };
  },
};
