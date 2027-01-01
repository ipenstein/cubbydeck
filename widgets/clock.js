import { h, t, icon, iconButton } from '../lib/dom.js';
import { progressRing } from '../lib/progress-ring.js';
import * as timers from '../lib/timers.js';
import { guard, popupMenu } from '../lib/ui.js';
import { askConsent, describe, getWeather, hasConsent } from '../lib/weather.js';

const CHECK_EVERY = 5 * 60000; // ms, getWeather() decides whether to ask the service

/** Adds the weather to the widget and keeps it up to date. Returns a function that stops it. */
function showWeather(body, place, lang) {
  const el = h('div', { class: 'weather' });
  body.append(el);
  const degrees = (n) => `${new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }).format(Math.round(n) || 0)}°`;
  const source = h('a', { href: 'https://open-meteo.com/', target: '_blank', rel: 'noopener', 'data-tip': t('weatherSource') }, 'Open-Meteo');
  let alive = true;

  const refresh = async () => {
    if (document.hidden) return;
    if (!await hasConsent()) {
      if (!alive || el.querySelector('button')) return;
      el.replaceChildren(h('p', {}, t('weatherConsent')), h('button', {
        type: 'button', class: 'button small', onclick: () => guard(() => askConsent().then((given) => given && refresh())),
      }, t('weatherConsentGive')));
      return;
    }
    const now = await getWeather(place);
    if (!alive) return;
    if (!now) {
      el.replaceChildren(h('p', {}, t('weatherUnavailable', place.name)));
      return;
    }
    const [symbol, text] = describe(now.code, now.isDay);
    const details = [`${degrees(now.min)} / ${degrees(now.max)}`, now.rain !== null && t('weatherRainChance', now.rain)];
    el.replaceChildren(
      h('p', { class: 'weather-now' }, icon(symbol), h('strong', {}, degrees(now.temperature))),
      h('p', {}, t(text)),
      h('p', {}, details.filter(Boolean).join(' · ')),
      h('p', { class: 'weather-place' }, h('span', { class: 'label', 'data-tip': true }, place.name), source));
  };
  refresh();
  const timer = setInterval(refresh, CHECK_EVERY);
  document.addEventListener('visibilitychange', refresh);
  return () => {
    alive = false;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', refresh);
  };
}

const PRESETS = [5, 10, 15, 30]; // minutes

function rest(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return (parts[0] ? parts : parts.slice(1)).map((n) => String(n).padStart(2, '0')).join(':');
}

/** Adds the timers to the widget: running ones as pills, and a form behind a button. Returns a function that stops it. */
function showTimers(body, setActions, lang) {
  const pills = h('div', { class: 'timers', hidden: true });
  const input = h('input', { type: 'text', 'aria-label': t('timerNew'), placeholder: t('timerPlaceholder'), autocomplete: 'off', maxlength: 80 });
  const error = h('p', { class: 'form-error', role: 'alert' });
  const form = h('form', { class: 'timer-form', hidden: true, novalidate: true }, input,
    h('div', { class: 'timer-presets' }, PRESETS.map((n) => h('button', { type: 'button', class: 'button small', onclick: () => begin(`${n} ${input.value}`) }, t('timerMinutes', n)))),
    error, h('p', { class: 'hint' }, t('timerHint')));
  const toggle = iconButton('timer', t('timerNew'), () => show(form.hidden), { 'aria-expanded': 'false' });
  const time = new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' });
  let views = []; // { timer, paint(), remove() }
  let shown = '';

  function show(on) {
    form.hidden = !on;
    toggle.setAttribute('aria-expanded', String(on));
    error.textContent = '';
    input.value = '';
    if (on) input.focus();
  }
  function begin(text) {
    const timer = timers.parse(text);
    if (!timer) {
      error.textContent = t('timerInvalid');
      input.focus();
      return;
    }
    show(false);
    guard(() => timers.add(timer));
  }
  form.addEventListener('submit', (event) => { event.preventDefault(); begin(input.value); });
  form.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    show(false);
    toggle.focus();
  });

  /** A click offers to end the timer or to make it longer. */
  function pillOf(timer) {
    const { id, name, clock, start, end, over } = timer;
    const circle = !clock && !over && progressRing(0.11);
    const value = h('b', {});
    const el = h('button', { type: 'button', class: `timer${over ? ' over' : ''}`, dataset: { id }, 'aria-haspopup': 'menu', 'data-tip': '' },
      circle ? circle.el : icon('bell'), value, name && h('span', { class: 'label' }, name));
    const menu = popupMenu(name || t('timerNew'), [
      ['plus', t('timerMore', timers.MORE), () => timers.extend(id)], ['close', t('timerEnd'), () => timers.remove(id)],
    ]);
    menu.attach(el);
    const paint = () => {
      value.textContent = over ? t('timerOver') : clock ? t('timerAt', time.format(end)) : rest(end - Date.now());
      circle?.set?.(Math.min(1, (Date.now() - start) / (end - start)));
    };
    paint();
    return { timer, el, paint, remove: () => menu.remove() };
  }

  function paint(list) {
    const state = JSON.stringify(list);
    if (state === shown) return;
    shown = state;
    const focused = pills.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    views.forEach((view) => view.remove());
    views = list.map(pillOf);
    pills.replaceChildren(...views.map((view) => view.el));
    pills.hidden = !list.length;
    if (focused) (views.find((view) => view.timer.id === focused)?.el ?? toggle).focus();
  }

  setActions(toggle);
  body.append(form, pills);
  guard(async () => paint(await timers.read()));
  const stop = timers.onChange(paint);
  // The background ends timers as well, but alarms may come late. With an open tab it is exact.
  const ticking = setInterval(() => {
    if (!views.length) return;
    views.forEach((view) => view.paint());
    if (views.some(({ timer }) => !timer.over && timer.end <= Date.now())) guard(() => timers.finish());
  }, 250);
  return () => {
    clearInterval(ticking);
    stop();
    views.forEach((view) => view.remove());
  };
}

export default {
  type: 'clock',
  label: 'widgetClock',
  icon: 'clock',
  header: false,
  fields: [
    { key: 'date', type: 'checkbox', label: 'showDate', default: true },
    { key: 'seconds', type: 'checkbox', label: 'showSeconds', default: false },
    { key: 'place', type: 'place', label: 'weatherPlace', default: null },
  ],
  render({ body, config, setActions }) {
    const lang = chrome.i18n.getUILanguage();
    const time = new Intl.DateTimeFormat(lang, {
      hour: '2-digit', minute: '2-digit', second: config.seconds ? '2-digit' : undefined,
    });
    const date = new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const timeEl = h('time', { class: 'clock-time' });
    const dateEl = h('p', { class: 'clock-date' });
    body.append(h('div', {}, timeEl, config.date && dateEl));

    let timer;
    const tick = () => {
      const now = new Date();
      timeEl.textContent = time.format(now);
      dateEl.textContent = date.format(now);
      const step = config.seconds ? 1000 : 60000;
      timer = setTimeout(tick, step - (now.getTime() % step) + 5);
    };
    tick();
    const stopWeather = config.place ? showWeather(body, config.place, lang) : () => {};
    const stopTimers = showTimers(body, setActions, lang);
    return () => { clearTimeout(timer); stopWeather(); stopTimers(); };
  },
};
