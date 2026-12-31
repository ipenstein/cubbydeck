import { h, t, icon, iconButton } from '../lib/dom.js';
import { guard, popupMenu } from '../lib/ui.js';
import * as pomodoro from '../lib/pomodoro.js';

const SOUND_ICONS = { rain: 'rain', sea: 'waves', stream: 'stream', forest: 'tree', wind: 'wind', fire: 'fire', cafe: 'cup', noise: 'levels' };
const clock = (ms) => {
  const seconds = Math.ceil(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};

/** Circle that fills up: { el, set(share) }. width: of the line, as a part of the size. */
function progressRing(width) {
  const svg = (name, attributes) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
    return el;
  };
  const size = 200;
  const circle = { cx: size / 2, cy: size / 2, r: (size * (1 - width)) / 2, pathLength: 1, 'stroke-width': size * width };
  const el = svg('svg', { viewBox: `0 0 ${size} ${size}`, class: 'progress-ring', 'aria-hidden': 'true' });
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

const progress = (state) => Math.min(1, 1 - pomodoro.timeLeft(state) / pomodoro.duration(state));
const actionOf = ({ endsAt, remaining }) => t(endsAt !== null ? 'pomodoroPause' : remaining === null ? 'pomodoroStart' : 'pomodoroResume');
const startOrPause = (s) => (s.endsAt === null ? pomodoro.start(s) : pomodoro.pause(s));

/** Connects views with the timer: { state, act(fn), views, stop() }. A view has paint() and paintTime(), called every second. */
async function connect(config) {
  const timer = {
    state: await pomodoro.read(),
    views: new Set(),
    act: (fn) => guard(() => pomodoro.change((s) => {
      s.plan = { ...config };
      fn(s);
    })),
  };
  // Changed settings apply at once, a running phase keeps its end.
  const { plan } = timer.state;
  if (Object.keys(config).some((key) => config[key] !== plan[key])) timer.state = await pomodoro.change((s) => { s.plan = { ...config }; });
  // The background ends a phase as well, but alarms may come late. With an open tab it is exact.
  const tick = () => {
    if (timer.state.endsAt === null) return;
    timer.views.forEach((view) => view.paintTime());
    if (timer.state.endsAt <= Date.now()) guard(() => pomodoro.change((s) => pomodoro.finish(s)));
  };
  const unsubscribe = pomodoro.onChange((next) => {
    timer.state = next;
    timer.views.forEach((view) => view.paint());
  });
  const interval = setInterval(tick, 200);
  timer.stop = () => {
    clearInterval(interval);
    unsubscribe();
  };
  return timer;
}

/** Buttons for the sounds and the volume: { el, paint() }. steady: keeps the slider without a sound, so that nothing moves. */
function soundControls(timer, steady) {
  const { act } = timer;
  const buttons = pomodoro.SOUNDS.map((name) => iconButton(SOUND_ICONS[name], t(`sound_${name}`),
    () => act((s) => pomodoro.toggleSound(s, name)), { dataset: { sound: name } }));
  const volume = h('input', {
    type: 'range', min: 5, max: 100, step: 5, 'aria-label': t('volume'),
    oninput: () => act((s) => { s.volume = volume.valueAsNumber / 100; }),
  });
  return {
    el: h('div', { class: 'pomodoro-sounds menu-row' }, buttons, volume),
    paint() {
      const { sound, muted, volume: level } = timer.state;
      for (const button of buttons) {
        const chosen = button.dataset.sound === sound;
        button.setAttribute('aria-pressed', String(chosen && !muted));
        button.classList.toggle('waiting', chosen && muted); // comes back with the timer
      }
      volume.hidden = !sound && !steady;
      volume.disabled = !sound;
      if (document.activeElement !== volume) volume.value = Math.round(level * 100);
    },
  };
}

/** The timer with its buttons, in the focus mode with a ring around the time. more: other buttons. */
function timerView(timer, { ring = false, more = [] } = {}) {
  const { act } = timer;
  const time = h('div', { class: 'pomodoro-time', role: 'timer' });
  const phase = h('span', { class: 'pomodoro-phase' });
  const rounds = h('span', { class: 'pomodoro-rounds', role: 'img' });
  const bar = h('span', {});
  const toggle = h('button', { type: 'button', class: 'button primary', onclick: () => act(startOrPause) });
  const skip = iconButton('skip', t('pomodoroSkip'), () => act((s) => pomodoro.next(s)));
  const reset = iconButton('restart', t('pomodoroReset'), () => act(pomodoro.reset));
  const sounds = soundControls(timer, ring);
  const circle = ring && progressRing(0.025);

  const view = {
    main: toggle,
    parts: [
      ...(ring ? [h('div', { class: 'pomodoro-ring' }, circle.el, phase, time, rounds)]
        : [h('div', { class: 'pomodoro-head' }, phase, rounds), time, h('div', { class: 'pomodoro-bar' }, bar)]),
      h('div', { class: 'pomodoro-controls' }, toggle, skip, reset, more.length > 0 && h('span', { class: 'pomodoro-sizes' }, more)),
      sounds.el,
    ],
    paintTime() {
      time.textContent = clock(pomodoro.timeLeft(timer.state));
      if (ring) circle.set(progress(timer.state));
      else bar.style.scale = `${progress(timer.state)} 1`;
    },
    paint() {
      const { state } = timer;
      view.box.dataset.phase = state.phase;
      phase.textContent = t(`pomodoro_${state.phase}`);
      const done = state.phase === 'focus' ? state.round - 1 : state.round;
      rounds.setAttribute('aria-label', t('pomodoroRoundOf', state.round, state.plan.rounds));
      rounds.replaceChildren(...Array.from({ length: state.plan.rounds }, (_, i) =>
        h('i', { class: i < done ? 'done' : i === done && state.phase === 'focus' ? 'now' : null })));
      toggle.replaceChildren(icon(state.endsAt === null ? 'play' : 'pause'), actionOf(state));
      reset.disabled = pomodoro.isFresh(state);
      sounds.paint();
      view.paintTime();
    },
  };
  return view;
}

/** Function that shows a timer in the focus mode, and close() for when the timer is gone. */
function focusOf(timer, focusMode) {
  let leave = null;
  return {
    enter: () => guard(async () => {
      const view = timerView(timer, { ring: true });
      view.box = h('div', { class: 'widget-body' }, view.parts);
      view.paint();
      timer.views.add(view);
      let open = true;
      const close = await focusMode({
        label: t('widgetPomodoro'), content: view.box, first: view.main,
        onClose: () => { open = false; leave = null; timer.views.delete(view); },
      });
      if (open) leave = close;
    }),
    close: () => leave?.(false),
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
  async render({ body, config, focusMode, minimize }) {
    const timer = await connect(config);
    const focus = focusOf(timer, focusMode);
    const view = timerView(timer, { more: [
      iconButton('minus', t('minimize'), minimize),
      iconButton('expand', t('focusEnter'), focus.enter, { class: 'icon-button focus-enter focus-target' }),
    ] });
    view.box = body;
    body.append(...view.parts);
    timer.views.add(view);
    view.paint();
    return () => {
      timer.stop();
      focus.close();
    };
  },
  /** Minimized: the time with a button in a ring. A click opens what it was before, the context menu has the rest. */
  async pill({ el, config, minimized, open, openSettings, focusMode }) {
    const timer = await connect(config);
    const focus = focusOf(timer, focusMode);
    const { act } = timer;
    const circle = progressRing(0.09);
    const symbol = h('span', {});
    const toggle = h('button', { type: 'button', class: 'pill-toggle', onclick: () => act(startOrPause) }, circle.el, symbol);
    const label = t(minimized === 'focus' ? 'focusEnter' : 'pomodoroOpen');
    const time = h('button', {
      type: 'button', class: 'pill-time focus-target', onclick: () => (minimized === 'focus' ? focus.enter() : open()),
    });
    el.append(toggle, time);

    const menu = popupMenu(t('widgetPomodoro'));
    const sounds = soundControls(timer, true);
    el.addEventListener('contextmenu', (event) => {
      const { state } = timer;
      menu.openAt(event, [
        [state.endsAt === null ? 'play' : 'pause', actionOf(state), () => act(startOrPause)],
        ['skip', t('pomodoroSkip'), () => act((s) => pomodoro.next(s))],
        !pomodoro.isFresh(state) && ['restart', t('pomodoroReset'), () => act(pomodoro.reset)],
        null,
        h('p', {}, t('pomodoroSounds')),
        sounds.el,
        null,
        ['timer', t('pomodoroOpen'), open],
        ['expand', t('focusEnter'), focus.enter],
        ['settings', t('widgetSettings'), openSettings],
      ].filter((item) => item !== false));
    });

    let { phase } = timer.state;
    const view = {
      paintTime() {
        time.textContent = clock(pomodoro.timeLeft(timer.state));
        circle.set(progress(timer.state));
      },
      paint() {
        const { state } = timer;
        el.dataset.phase = state.phase;
        el.classList.toggle('paused', state.endsAt === null);
        symbol.replaceChildren(icon(state.endsAt === null ? 'play' : 'pause'));
        toggle.setAttribute('aria-label', actionOf(state));
        toggle.dataset.tip = actionOf(state);
        // Too much for the pill itself
        const about = `${t(`pomodoro_${state.phase}`)}, ${t('pomodoroRoundOf', state.round, state.plan.rounds)}`;
        time.dataset.tip = about;
        time.setAttribute('aria-label', `${label}. ${about}`);
        sounds.paint();
        view.paintTime();
        if (state.phase !== phase && state.finished) el.classList.add('changed'); // a new phase draws attention once
        phase = state.phase;
      },
    };
    el.addEventListener('animationend', () => el.classList.remove('changed'));
    timer.views.add(view);
    view.paint();
    return () => {
      timer.stop();
      menu.remove();
      focus.close();
    };
  },
};
