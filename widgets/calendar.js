import { h, t, icon, iconButton, field, checkbox } from '../lib/dom.js';
import { ACCENTS, swatchOf as colorOf } from '../lib/accent.js';
import { addDays, toDate, toDay, weekOf } from '../lib/days.js';
import { askAccess, FeedError, hasAccess } from '../lib/remote.js';
import { formDialog, FormError, guard, toast } from '../lib/ui.js';
import * as calendars from '../lib/calendars.js';

/* Content: { calendars: [{ url, name, color, hidden }] }, color is a key of ACCENTS. */

const lang = chrome.i18n.getUILanguage();
const CHECK_EVERY = 5 * 60000; // ms
const MAX_DOTS = 3;
const COLORS = ['blue', 'green', 'orange', 'purple', 'red', 'cyan', 'amber', 'pink', 'teal', 'iris', 'bronze', 'violet', 'apricot', 'gray'];
const colorName = (name) => t(`accent${name[0].toUpperCase()}${name.slice(1)}`);

const today = () => toDay(new Date());
const format = (date, options) => new Intl.DateTimeFormat(lang, options).format(date);
const time = (at) => format(at, { hour: '2-digit', minute: '2-digit' });
const shortDay = (day) => format(toDate(day), { day: 'numeric', month: 'numeric' });
const longDay = (day) => format(toDate(day), { weekday: 'long', day: 'numeric', month: 'long' });
const upper = (text) => text[0].toLocaleUpperCase(lang) + text.slice(1);
const relative = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });

function normalize(raw) {
  const seen = new Set();
  return (Array.isArray(raw?.calendars) ? raw.calendars : [])
    .filter((c) => typeof c?.url === 'string' && /^https?:/.test(c.url) && URL.canParse(c.url) && !seen.has(c.url) && seen.add(c.url))
    .map((c) => ({ url: c.url, name: String(c.name ?? ''), color: Object.hasOwn(ACCENTS, c.color ?? '') ? c.color : COLORS[0], hidden: c.hidden === true }));
}

/** Name to begin with. Google calls the main calendar like the address of its owner. */
const firstName = (name, url) => (name.includes('@') ? t('calendarMine') : name.slice(0, 60) || new URL(url).hostname);

/** Button in the current color that opens all others: { el, value }. */
function colorPicker(name, color) {
  const group = `color-${crypto.randomUUID()}`;
  const button = h('button', { type: 'button', class: 'color-button' });
  const show = (value) => {
    button.style.setProperty('--color', colorOf(value));
    button.setAttribute('aria-label', `${t('calendarColor', name)}: ${colorName(value)}`);
    button.dataset.tip = colorName(value);
  };
  const inputs = Object.keys(ACCENTS).map((value) => {
    const input = h('input', { type: 'radio', name: group, value, 'aria-label': colorName(value), 'data-tip': colorName(value) });
    input.style.setProperty('--color', colorOf(value));
    input.checked = value === color;
    input.addEventListener('change', () => show(value));
    return input;
  });
  const palette = h('div', { class: 'color-palette', popover: 'auto', role: 'radiogroup', 'aria-label': t('calendarColor', name) }, inputs);
  // Arrow keys only try colors out, a click or Enter takes one.
  palette.addEventListener('click', (event) => { if (event.target.matches('input') && event.detail) palette.hidePopover(); });
  palette.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    palette.hidePopover();
  });
  palette.addEventListener('toggle', (event) => {
    if (event.newState !== 'open') return;
    const box = button.getBoundingClientRect();
    const below = box.bottom + 6 + palette.offsetHeight <= window.innerHeight - 8;
    palette.style.top = `${below ? box.bottom + 6 : Math.max(8, box.top - 6 - palette.offsetHeight)}px`;
    palette.style.left = `${Math.max(8, Math.min(box.left, document.documentElement.clientWidth - palette.offsetWidth - 8))}px`;
    palette.classList.add('placed');
    inputs.find((x) => x.checked).focus({ focusVisible: false });
  });
  palette.addEventListener('beforetoggle', () => palette.classList.remove('placed'));
  button.popoverTargetElement = palette;
  show(color);
  return { el: h('span', { class: 'color-picker' }, button, palette), get value() { return inputs.find((x) => x.checked).value; } };
}

/** Text with its web addresses as links. */
const withLinks = (text) => text.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)])/).map((part, i) => (i % 2
  ? h('a', { href: part, target: '_blank', rel: 'noopener noreferrer' }, part) : part));

/** When an event takes place, in words. day: leaves out what is clear from it. */
function whenOf(event, day) {
  const { whole, start, end, first, last } = event;
  if (whole) return first === last ? t('calendarAllDay') : t('calendarUntil', shortDay(last));
  if (first === last) return end > start ? `${time(start)} – ${time(end)}` : time(start);
  if (day === first) return t('calendarFrom', time(start));
  return day === last ? t('calendarUntil', time(end)) : t('calendarAllDay');
}

function fullTime({ whole, start, end, first, last }) {
  if (first === last) return [longDay(first), whole ? t('calendarAllDay') : whenOf({ whole, start, end, first, last })].join(', ');
  const at = (day, moment) => (whole ? longDay(day) : `${longDay(day)}, ${time(moment)}`);
  return `${at(first, start)} – ${at(last, end)}`;
}

function showEvent(event, day) {
  const page = calendars.pageOf(event.calendar.url, day) ?? event.link;
  const button = (address, name, label) => address && h('a', { class: 'button', href: address, target: '_blank', rel: 'noopener noreferrer' }, icon(name), label);
  const name = h('span', { class: 'calendar-name' }, event.calendar.name);
  name.style.setProperty('--color', colorOf(event.calendar.color));
  formDialog({
    title: event.title || t('calendarNoTitle'),
    className: 'event-dialog',
    content: [
      h('p', {}, fullTime(event)), event.place && h('p', {}, withLinks(event.place)), name,
      event.text && h('p', { class: 'event-text' }, withLinks(event.text)),
      (event.meeting || page) && h('div', { class: 'event-links' }, button(event.meeting, 'play', t('calendarJoin')),
        button(page, 'external', t(page === event.link ? 'calendarOpenPage' : 'calendarOpenGoogle'))),
    ],
    submit: t('close'),
    cancel: false,
  });
}

export default {
  type: 'calendar',
  shareable: true,
  label: 'widgetCalendar',
  icon: 'calendar',
  header: true,
  scrollable: true,
  fields: [
    { key: 'month', type: 'checkbox', label: 'calendarMonth', default: true },
    { key: 'days', type: 'number', label: 'calendarDays', default: 7, min: 1, max: 90 },
    { key: 'minutes', type: 'number', label: 'feedMinutes', default: 30, min: 10, max: 1440 },
  ],
  async render({ body, config, data: store, setActions, id }) {
    let list = normalize(await store.get());
    let kept = {};
    let errors = {};
    let access = true;
    let loading = false;
    let chosen = null; // day picked in the month, null for the coming days
    let month = today().slice(0, 7);
    let painted = ''; // what the list depends on besides the events, see tick()

    const urls = () => list.map((c) => c.url);
    const change = (fn) => navigator.locks.request(`calendar:${id}`, async () => {
      const next = fn(normalize(await store.get()));
      await store.set({ calendars: next });
      list = normalize({ calendars: next });
    });

    /* ---------- Calendars ---------- */

    function add() {
      const addresses = h('textarea', { class: 'calendar-addresses', rows: 4, spellcheck: false, placeholder: 'https://…/basic.ics' });
      formDialog({
        title: t('calendarAdd'),
        content: [field(t('calendarAddresses'), addresses), h('p', { class: 'hint' }, t('calendarHint')), h('p', { class: 'hint' }, t('calendarSecret'))],
        submit: t('add'),
        onSubmit: async () => {
          const lines = [...new Set(addresses.value.split(/\s+/).filter(Boolean))];
          const wanted = lines.map((line) => ({ line, url: calendars.calendarAddress(line) }));
          if (!lines.length || wanted.some((x) => !x.url)) throw new FormError(t(lines.length > 1 ? 'calendarInvalidLine' : 'urlInvalid'));
          // First of all, as the browser only accepts the question right in the click.
          if (!await askAccess(wanted.map((x) => x.url))) throw new FormError(t('calendarNoAccess'));
          const fresh = wanted.filter((x) => !urls().includes(x.url));
          if (!fresh.length) throw new FormError(t('calendarExists'));
          const loaded = {};
          const failed = [];
          await Promise.all(fresh.map(async ({ line, url }) => {
            try {
              loaded[url] = await calendars.loadCalendar(url);
            } catch (error) {
              if (!(error instanceof FeedError)) throw error;
              failed.push({ line, message: t(error.message) });
            }
          }));
          const found = fresh.filter(({ url }) => loaded[url]);
          if (found.length) {
            await calendars.keep(loaded);
            await change((all) => {
              const next = [...all];
              for (const { url } of found) {
                const color = COLORS.find((c) => !next.some((x) => x.color === c)) ?? COLORS[next.length % COLORS.length];
                next.push({ url, name: firstName(loaded[url].name, url), color, hidden: false });
              }
              return next;
            });
            access = await hasAccess(urls());
            await paint();
          }
          if (!failed.length) return;
          addresses.value = failed.map((x) => x.line).join('\n');
          throw new FormError(found.length ? t('calendarSomeFailed', found.length, failed[0].message) : failed[0].message);
        },
      });
      addresses.focus();
    }

    function manage() {
      const colors = {}; // url -> picker
      const rows = h('div', { class: 'calendar-rows' }, list.map(({ url, name, color, hidden }) => {
        colors[url] = colorPicker(name, color);
        const row = h('div', { dataset: { url } },
          colors[url].el, h('input', { type: 'text', value: name, 'aria-label': t('calendarNameOf', name) }),
          iconButton('close', t('feedRemove', name), () => row.remove()), checkbox(t('calendarVisible'), !hidden).el);
        return row;
      }));
      formDialog({
        title: t('calendarManage'),
        content: [rows],
        submit: t('save'),
        onSubmit: async () => {
          const values = Object.fromEntries([...rows.children].map((row) => [row.dataset.url, {
            name: row.querySelector('[type="text"]').value.trim(), color: colors[row.dataset.url].value, hidden: !row.querySelector('[type="checkbox"]').checked,
          }]));
          const shown = urls();
          // A calendar added in another tab meanwhile isn't in the form and stays.
          await change((all) => all.filter((c) => c.url in values || !shown.includes(c.url))
            .map((c) => ({ ...c, ...values[c.url], name: values[c.url]?.name || c.name })));
          const gone = shown.filter((url) => !(url in values));
          if (gone.length) await calendars.forget(gone);
          await paint();
        },
      });
    }

    /* ---------- Month ---------- */

    const firstOf = (value) => `${value}-01`;
    const moveMonth = (n) => {
      const date = toDate(firstOf(month));
      date.setMonth(date.getMonth() + n);
      month = toDay(date).slice(0, 7);
    };

    function monthView(sources) {
      const grid = Array.from({ length: 6 }, (_, i) => weekOf(addDays(firstOf(month), i * 7)));
      const weeks = grid.filter((week) => week.some((day) => day.startsWith(month)));
      const days = calendars.byDay(sources, weeks[0][0], weeks.at(-1)[6]);
      const now = today();
      const stop = chosen?.startsWith(month) ? chosen : now.startsWith(month) ? now : firstOf(month); // the one Tab leads to
      const name = upper(format(toDate(firstOf(month)), { month: 'long', year: 'numeric' }));
      const go = (n) => { moveMonth(n); draw(); body.querySelector(`.month-nav [data-go="${n}"]`)?.focus(); };
      const nav = h('div', { class: 'month-nav' },
        iconButton('back', t('previousMonth'), () => go(-1), { 'data-go': -1 }),
        h('strong', { 'aria-live': 'polite' }, name),
        iconButton('next', t('nextMonth'), () => go(1), { 'data-go': 1 }));
      const cell = (day) => {
        const events = days.get(day) ?? [];
        const colors = [...new Set(events.map((e) => e.calendar.color))].slice(0, MAX_DOTS);
        const label = [longDay(day), events.length ? t(events.length === 1 ? 'calendarOne' : 'calendarMany', events.length) : null].filter(Boolean).join(', ');
        return h('button', {
          type: 'button', class: `day${day.startsWith(month) ? '' : ' other'}${day === now ? ' now' : ''}`, dataset: { day }, tabindex: day === stop ? 0 : -1,
          'aria-label': label, 'aria-pressed': String(day === chosen), 'aria-current': day === now ? 'date' : null, onclick: () => pick(day === chosen ? null : day, day),
        }, String(toDate(day).getDate()), h('span', { class: 'dots' }, colors.map((c) => {
          const dot = h('i');
          dot.style.setProperty('--color', colorOf(c));
          return dot;
        })));
      };
      const names = weeks[0].map((day) => h('span', { 'aria-hidden': 'true' }, format(toDate(day), { weekday: 'short' })));
      return h('div', { class: 'month' }, nav, h('div', { class: 'month-days', onkeydown: moveInMonth }, names, weeks.flat().map(cell)));
    }

    function pick(day, focus) {
      chosen = day;
      if (day) month = day.slice(0, 7);
      draw();
      body.querySelector(`[data-day="${focus}"]`)?.focus();
    }

    function moveInMonth(event) {
      const from = event.target.dataset.day;
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
      if (!from || !step) return;
      event.preventDefault();
      const to = addDays(from, step);
      if (to.slice(0, 7) !== month) {
        month = to.slice(0, 7);
        draw();
      }
      const button = body.querySelector(`[data-day="${to}"]`);
      body.querySelectorAll('.day[tabindex="0"]').forEach((x) => { x.tabIndex = -1; });
      button.tabIndex = 0;
      button.focus();
    }

    /* ---------- List ---------- */

    function row(event, day) {
      const past = event.whole ? false : event.end < Date.now() && event.end > 0;
      const title = event.title || t('calendarNoTitle');
      const about = [whenOf(event, day), event.place && !/^https?:/.test(event.place) && event.place].filter(Boolean).join(' · ');
      const el = h('li', { class: past ? 'past' : null },
        h('button', { type: 'button', class: 'event', 'data-tip': '', onclick: () => showEvent(event, day) },
          h('span', { class: 'label' }, title), h('span', { class: 'event-about' }, about)),
        event.meeting && !past && h('a', { class: 'icon-button', href: event.meeting, target: '_blank', rel: 'noopener noreferrer', 'data-tip': t('calendarJoin'), 'aria-label': `${t('calendarJoin')}: ${title}` }, icon('external')));
      el.style.setProperty('--color', colorOf(event.calendar.color));
      return el;
    }

    function heading(day) {
      const distance = Math.round((Date.parse(day) - Date.parse(today())) / 86400000);
      const near = Math.abs(distance) <= 1 ? upper(relative.format(distance, 'day')) : null;
      return h('h3', { class: 'event-day' }, [near, longDay(day)].filter(Boolean).join(', '));
    }

    function listView(sources) {
      const from = chosen ?? today();
      const to = chosen ?? addDays(from, config.days - 1);
      const days = calendars.byDay(sources, from, to);
      const parts = [];
      // Today is always there, so that a free day can be told from a missing one.
      for (const day of [...new Set([from, ...days.keys()])].sort()) {
        const events = days.get(day);
        parts.push(heading(day), events ? h('ul', { class: 'events' }, events.map((e) => row(e, day))) : h('p', { class: 'empty' }, t('calendarFree')));
      }
      if (chosen) parts.push(h('button', { type: 'button', class: 'button small', onclick: () => pick(null, today()) }, t('calendarBack')));
      return parts;
    }

    function draw() {
      painted = signature();
      const spinner = iconButton('restart', t('feedRefresh'), () => guard(() => update(0)));
      spinner.classList.toggle('spinning', loading);
      const plus = iconButton('plus', t('calendarAdd'), add);
      setActions(...(list.length ? [plus, iconButton('edit', t('calendarManage'), manage), spinner] : [plus]));
      if (!list.length) {
        body.replaceChildren(h('div', { class: 'empty' }, h('p', {}, t('calendarEmpty')), h('button', { type: 'button', class: 'button', onclick: add }, icon('plus'), t('calendarAdd'))));
        return;
      }
      const sources = list.filter((c) => !c.hidden).map((c) => ({ ...c, kept: kept[c.url] }));
      const parts = [];
      if (!access) {
        parts.push(h('div', { class: 'notice' }, h('span', {}, t('calendarAccessMissing')), h('button', { type: 'button', class: 'button small', onclick: () => {
          askAccess(urls()).then((granted) => {
            access = granted;
            return granted ? update(0) : toast(t('calendarNoAccess'));
          }).catch((error) => toast(t('failed', error.message)));
        } }, t('parkingAllow'))));
      }
      if (config.month) parts.push(monthView(sources));
      if (loading && !sources.some((s) => s.kept)) parts.push(h('p', { class: 'empty' }, t('feedLoading')));
      else parts.push(...listView(sources));
      for (const { url, name } of list) {
        if (access && errors[url]) parts.push(h('p', { class: 'feed-error' }, `${name}: ${t(errors[url])}`));
      }
      const { scrollTop } = body;
      body.replaceChildren(...parts);
      body.scrollTop = scrollTop;
    }

    async function paint() {
      kept = await calendars.readKept();
      draw();
    }

    /** Loads what is older than maxAge and shows it. */
    async function update(maxAge = config.minutes * 60000) {
      if (!list.length || !access || loading) return;
      if (maxAge && list.every(({ url }) => Math.abs(Date.now() - (kept[url]?.at ?? 0)) < maxAge)) return;
      loading = true;
      draw();
      try {
        errors = await calendars.refresh(urls(), maxAge);
      } finally {
        loading = false;
        await paint();
      }
    }

    /** Changes at midnight and when an event ends. */
    const signature = () => {
      const day = today();
      const ended = list.flatMap(({ url }) => kept[url]?.events ?? []).filter(([, start, end]) => typeof start === 'number' && end < Date.now()).length;
      return `${day} ${ended}`;
    };
    const tick = () => {
      if (document.hidden || !list.length || body.contains(document.activeElement) || signature() === painted) return;
      if (!painted.startsWith(today())) {
        if (month === painted.slice(0, 7)) month = today().slice(0, 7);
        chosen = null;
      }
      draw();
    };

    if (list.length) access = await hasAccess(urls());
    await paint();
    guard(update);

    const check = () => { if (!document.hidden) { tick(); guard(update); } };
    const timers = [setInterval(check, CHECK_EVERY), setInterval(tick, 30000)];
    document.addEventListener('visibilitychange', check);
    const stop = store.onChange((value) => {
      list = normalize(value);
      guard(async () => {
        access = !list.length || await hasAccess(urls());
        await paint();
      });
    });
    return () => {
      timers.forEach(clearInterval);
      document.removeEventListener('visibilitychange', check);
      stop();
    };
  },
};
