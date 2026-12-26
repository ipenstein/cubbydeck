import { h, t, icon } from '../lib/dom.js';
import { describe, getWeather } from '../lib/weather.js';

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

export default {
  type: 'clock',
  label: 'widgetClock',
  icon: 'clock',
  color: 'slate',
  header: false,
  fields: [
    { key: 'date', type: 'checkbox', label: 'showDate', default: true },
    { key: 'seconds', type: 'checkbox', label: 'showSeconds', default: false },
    { key: 'place', type: 'place', label: 'weatherPlace', default: null },
  ],
  render({ body, config }) {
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
    return () => { clearTimeout(timer); stopWeather(); };
  },
};
