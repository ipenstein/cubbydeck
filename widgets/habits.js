import { h, t, icon, iconButton, field, checkbox, select } from '../lib/dom.js';
import { formDialog, FormError, guard, toast } from '../lib/ui.js';
import { addDays, toDate, toDay, weekOf } from '../lib/days.js';
import * as habits from '../lib/habits.js';

const lang = chrome.i18n.getUILanguage();
const today = () => toDay(new Date());
const format = (day, options) => new Intl.DateTimeFormat(lang, options).format(toDate(day));
const longDay = (day) => format(day, { weekday: 'long', day: 'numeric', month: 'numeric' });
const normalize = (raw) => habits.normalizeData(raw, today());

function habitForm(item) {
  const name = h('input', { type: 'text', value: item?.name ?? '' });
  const rhythm = select(habits.RHYTHMS.map((r) => [r, t(`habitRhythm_${r}`)]), item?.rhythm ?? 'daily');
  const weekdays = weekOf(today()).map((day) => {
    const n = toDate(day).getDay();
    return { n, ...checkbox(format(day, { weekday: 'short' }), item?.weekdays.includes(n) ?? false) };
  });
  const weekdayField = h('fieldset', {}, h('legend', {}, t('weekdays')), h('div', { class: 'weekdays' }, weekdays.map((d) => d.el)));
  const times = select([1, 2, 3, 4, 5, 6, 7].map((n) => [String(n), String(n)]), String(item?.times ?? 3));
  const timesField = field(t('habitTimes'), times);
  const update = () => {
    weekdayField.hidden = rhythm.value !== 'weekdays';
    timesField.hidden = rhythm.value !== 'weekly';
  };
  rhythm.addEventListener('change', update);
  update();
  return {
    content: [field(t('medName'), name), field(t('rhythm'), rhythm), weekdayField, timesField],
    values() {
      const values = {
        name: name.value.trim(),
        rhythm: rhythm.value,
        weekdays: weekdays.filter((d) => d.input.checked).map((d) => d.n),
        times: Number(times.value),
      };
      if (!values.name) throw new FormError(t('medNameMissing'));
      if (values.rhythm === 'weekdays' && !values.weekdays.length) throw new FormError(t('weekdaysMissing'));
      return values;
    },
  };
}

export default {
  type: 'habits',
  shareable: true,
  label: 'widgetHabits',
  icon: 'habits',
  color: 'green',
  header: true,
  scrollable: true,
  confirmRemove: 'habitsRemove',
  fields: [],
  async render({ body, data: store, setActions, id }) {
    let data = normalize(await store.get());
    let chosenDay = null; // a day of the week shown, null follows the current week
    let paintedOn;

    /** Changes the latest stored data. The lock covers other tabs, so nothing gets lost. */
    const change = (fn) => navigator.locks.request(`habits:${id}`, async () => {
      const next = normalize(await store.get());
      const result = fn(next);
      await store.set(next);
      data = next;
      paint();
      return result;
    });

    async function edit(item) {
      const form = habitForm(item);
      await formDialog({
        title: t(item ? 'habitEdit' : 'habitAdd'),
        content: form.content,
        submit: t(item ? 'save' : 'add'),
        onSubmit: async () => {
          const values = form.values();
          await change((d) => habits.saveHabit(d, { id: item?.id ?? crypto.randomUUID(), ...values }));
        },
        extra: item && { label: t('delete'), run: async () => {
          const restore = await change((d) => habits.removeHabit(d, item.id));
          if (restore) toast(t('medDeleted', item.name), { label: t('undo'), run: () => change(restore) });
        } },
      });
    }

    const toggle = (item, day, done) => guard(() => change((d) => habits.setDone(d, day, item.id, done)));

    function row(item, days, current) {
      const count = habits.countDone(data, days, item.id);
      let name;
      if (days.includes(current)) {
        const { input, el } = checkbox(item.name, habits.isDone(data, current, item.id));
        input.dataset.key = `today-${item.id}`;
        input.addEventListener('change', () => toggle(item, current, input.checked));
        name = el;
      } else {
        name = h('div', { class: 'check' }, h('span', {}, item.name));
      }
      const label = name.querySelector('span');
      label.className = 'label';
      name.dataset.tip = '';
      if (item.rhythm === 'weekly') name.append(h('span', { class: 'count', 'aria-label': t('habitCount', count, item.times) }, `${count}/${item.times}`));

      return h('li', { class: days.includes(current) && habits.isDone(data, current, item.id) ? 'done' : null },
        h('div', { class: 'habit' }, name,
          iconButton('edit', t('editNamed', item.name), () => guard(() => edit(item)), { class: 'icon-button edit' })),
        h('div', { class: 'week', role: 'group', 'aria-label': item.name }, days.map((day) => {
          const done = habits.isDone(data, day, item.id);
          return h('button', {
            type: 'button',
            class: [day === current && 'today', habits.isDayOff(item, day) && 'off'].filter(Boolean).join(' ') || null,
            'aria-pressed': String(done),
            'aria-label': longDay(day),
            disabled: day > current,
            dataset: { key: `${day}-${item.id}` },
            onclick: () => toggle(item, day, !done),
          });
        })));
    }

    function paint() {
      const current = today();
      paintedOn = current;
      const focused = body.contains(document.activeElement) ? document.activeElement.dataset.key : null;
      if (!data.habits.length) {
        body.replaceChildren(h('div', { class: 'empty' }, h('p', {}, t('habitsEmpty')),
          h('button', { type: 'button', class: 'button', onclick: () => guard(() => edit()) }, icon('plus'), t('habitAdd'))));
        return;
      }
      const days = weekOf(chosenDay ?? current);
      const isCurrent = days.includes(current);
      const oldest = weekOf(addDays(current, -7 * habits.KEEP_WEEKS))[0];
      const show = (day) => { chosenDay = day >= weekOf(today())[0] ? null : day; paint(); };
      const range = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'numeric' }).formatRange(toDate(days[0]), toDate(days[6]));

      body.replaceChildren(
        h('div', { class: 'day-bar' },
          iconButton('back', t('previousWeek'), () => show(addDays(days[0], -7)), { disabled: days[0] <= oldest, dataset: { key: 'previous' } }),
          h('strong', {}, isCurrent ? t('thisWeek') : range),
          iconButton('next', t('nextWeek'), () => show(addDays(days[0], 7)), { disabled: isCurrent, dataset: { key: 'next' } })),
        h('div', { class: 'week weekday-names', 'aria-hidden': 'true' },
          days.map((day) => h('span', { class: day === current ? 'today' : null }, format(day, { weekday: 'narrow' })))),
        h('ul', {}, data.habits.map((item) => row(item, days, current))));
      if (focused) body.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
    }

    setActions(iconButton('plus', t('habitAdd'), () => guard(() => edit())));
    paint();

    // A new day starts with empty checkboxes.
    const timer = setInterval(() => { if (today() !== paintedOn) paint(); }, 30000);
    const stop = store.onChange((value) => { data = normalize(value); paint(); });
    return () => { clearInterval(timer); stop(); };
  },
};
