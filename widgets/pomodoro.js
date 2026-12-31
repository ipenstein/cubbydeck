import { h, t, icon, iconButton } from '../lib/dom.js';
import { guard } from '../lib/ui.js';
import * as pomodoro from '../lib/pomodoro.js';

const SOUND_ICONS = { rain: 'rain', sea: 'waves', stream: 'stream', forest: 'tree', wind: 'wind', fire: 'fire', cafe: 'cup', noise: 'levels' };
const clock = (ms) => {
  const seconds = Math.ceil(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};

/** Circle that fills up: { el, set(share) }. */
function progressRing() {
  const svg = (name, attributes) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
    return el;
  };
  const el = svg('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' });
  const circle = { cx: 100, cy: 100, r: 97, pathLength: 1 };
  const done = svg('circle', { ...circle, class: 'done' });
  el.append(svg('circle', circle), done);
  return {
    el,
    set(share) {
      done.style.strokeDashoffset = 1 - share;
      done.style.visibility = share > 0 ? '' : 'hidden'; // the round end would leave a dot
    },
  };
}

export default {
  type: 'pomodoro',
  label: 'widgetPomodoro',
  icon: 'timer',
  header: true,
  fields: [
    { key: 'focus', type: 'number', label: 'pomodoroFocusMinutes', default: 25, min: 1, max: 180 },
    { key: 'short', type: 'number', label: 'pomodoroShortMinutes', default: 5, min: 1, max: 60 },
    { key: 'long', type: 'number', label: 'pomodoroLongMinutes', default: 15, min: 1, max: 120 },
    { key: 'rounds', type: 'number', label: 'pomodoroRounds', default: 4, min: 1, max: 12 },
    { key: 'auto', type: 'checkbox', label: 'pomodoroAuto', default: false },
    { key: 'quietBreaks', type: 'checkbox', label: 'pomodoroQuietBreaks', default: true },
  ],
  async render({ body, config, focusMode }) {
    let state = await pomodoro.read();

    const act = (fn) => guard(() => pomodoro.change((s) => {
      s.plan = { ...config };
      fn(s);
    }));

    /** The timer with its buttons: { parts, main, paint(), paintTime() }. ring: around the time instead of a line below. */
    function timerView(ring) {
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
      const circle = ring && progressRing();
      const focus = !ring && iconButton('expand', t('focusEnter'), enter, { class: 'icon-button focus-enter' });
      const parts = [
        ...(ring ? [h('div', { class: 'pomodoro-ring' }, circle.el, phase, time, rounds)]
          : [h('div', { class: 'pomodoro-head' }, phase, rounds), time, h('div', { class: 'pomodoro-bar' }, bar)]),
        h('div', { class: 'pomodoro-controls' }, toggle, skip, reset, focus),
        h('div', { class: 'pomodoro-sounds' }, sounds, volume),
      ];

      /** The parts that change every second. */
      const paintTime = () => {
        const left = pomodoro.timeLeft(state);
        const done = Math.min(1, 1 - left / pomodoro.duration(state));
        time.textContent = clock(left);
        if (ring) circle.set(done);
        else bar.style.scale = `${done} 1`;
      };
      const paint = () => {
        const running = state.endsAt !== null;
        const label = t(running ? 'pomodoroPause' : state.remaining === null ? 'pomodoroStart' : 'pomodoroResume');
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
      return { parts, main: toggle, paint, paintTime };
    }

    let large = null; // { view, body } in the focus mode
    let leave = null;
    function enter() {
      const view = timerView(true);
      large = { view, body: h('div', { class: 'widget-body' }, view.parts) };
      paint();
      guard(async () => {
        const close = await focusMode({ label: t('widgetPomodoro'), content: large.body, first: view.main, onClose: () => { large = null; leave = null; } });
        if (large) leave = close;
      });
    }

    const small = timerView(false);
    body.append(...small.parts);
    const paint = () => {
      body.dataset.phase = state.phase;
      small.paint();
      if (!large) return;
      large.body.dataset.phase = state.phase;
      large.view.paint();
    };

    // The background ends a phase as well, but alarms may come late. With an open tab it is exact.
    const tick = () => {
      if (state.endsAt === null) return;
      small.paintTime();
      large?.view.paintTime();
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
      leave?.(false);
    };
  },
};
