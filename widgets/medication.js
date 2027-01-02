import { h, t, icon, iconButton, field, checkbox, select } from '../lib/dom.js';
import { formDialog, FormError, guard, toast } from '../lib/ui.js';
import { addDays, daysBetween, toDate, toDay } from '../lib/days.js';
import * as med from '../lib/medication.js';

const lang = chrome.i18n.getUILanguage();
const today = () => toDay(new Date());
const dayText = (day) => new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'numeric' }).format(toDate(day));
const fullDay = (day) => new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'numeric', year: 'numeric' }).format(toDate(day));
const weekdayName = (n) => new Intl.DateTimeFormat(lang, { weekday: 'short' }).format(new Date(2024, 0, 7 + n)); // a Sunday
const clockText = (date) => new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(date);
const nearDay = (day) => { // "today", "yesterday" or the date
  const ago = daysBetween(day, today());
  return ago < 2 ? new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(-ago, 'day') : dayText(day);
};
const number = (n) => med.formatAmount(n, lang);
const quantity = (n, unit) => `${number(n)} ${t(`unit_${unit}_${n > 0 && n <= 1 ? 'one' : 'many'}`)}`;
const plural = (key, n) => t(`${key}_${n === 1 ? 'one' : 'many'}`, n);
const timeName = ({ label, time }) => (label ? `${label}, ${time}` : time);

const defaultTimes = () => [['morning', '08:00'], ['noon', '12:00'], ['evening', '18:00'], ['night', '22:00']]
  .map(([id, time]) => ({ id, time, label: t(`time_${id}`) }));
const normalize = (raw) => med.normalizeData(raw, today(), defaultTimes());

/* ---------- Forms ---------- */

function readAmount(input, label, { required = false, positive = false } = {}) {
  const value = med.parseAmount(input.value);
  if (value === null && !required) return null;
  if (value === null || Number.isNaN(value) || (positive && !value)) throw new FormError(t('amountInvalid', label));
  return value;
}

const amountInput = (value) => h('input', { type: 'text', inputmode: 'decimal', value: value ? number(value) : '' });

function medForm(item, times) {
  const name = h('input', { type: 'text', value: item?.name ?? '' });
  const unit = select(med.UNITS.map((u) => [u, t(`unit_${u}_many`)]), item?.unit ?? 'tablet');
  const rhythm = select(med.RHYTHMS.map((r) => [r, t(`rhythm_${r}`)]), item?.rhythm ?? 'daily');
  const weekdays = [1, 2, 3, 4, 5, 6, 0].map((n) => ({ n, ...checkbox(weekdayName(n), item?.weekdays.includes(n) ?? false) }));
  const weekdayField = h('fieldset', {}, h('legend', {}, t('weekdays')), h('div', { class: 'weekdays' }, weekdays.map((d) => d.el)));
  const every = h('input', { type: 'number', min: 1, step: 1, value: item?.every ?? 14 });
  const start = h('input', { type: 'date', value: item?.start ?? today() });
  const end = h('input', { type: 'date', value: item?.end ?? '' });
  const doses = times.map((time) => ({ time, input: amountInput(item?.doses[time.id]) }));
  const doseField = h('fieldset', {}, h('legend', {}, t('dosePerTime')),
    h('div', { class: 'doses' }, doses.map(({ time, input }) => h('label', {}, h('span', {}, timeName(time)), input))));
  const neededDose = amountInput(item?.neededDose ?? 1);
  const track = checkbox(t('trackStock'), item?.track ?? true);
  const stock = h('input', { type: 'text', inputmode: 'decimal', value: number(item?.stock ?? 0) });
  const pack = amountInput(item?.pack);
  const warnDays = h('input', { type: 'text', inputmode: 'numeric', value: number(item?.warnDays ?? 14) });
  const warnStock = h('input', { type: 'text', inputmode: 'decimal', value: number(item?.warnStock ?? 5) });
  const shownStock = stock.value;

  const everyField = field(t('everyDays'), every);
  const startField = field(t('firstIntake'), start);
  const endField = field(t('lastIntake'), end);
  const neededField = field(t('neededDose'), neededDose);
  const warnDaysField = field(t('warnDays'), warnDays);
  const warnStockField = field(t('warnStock'), warnStock);
  const stockFields = h('div', { class: 'columns' }, field(t('stock'), stock), field(t('packSize'), pack), warnDaysField, warnStockField);
  const dateFields = h('div', { class: 'columns' }, everyField, startField, endField);
  const update = () => {
    const needed = rhythm.value === 'needed';
    weekdayField.hidden = rhythm.value !== 'weekdays';
    everyField.hidden = rhythm.value !== 'interval';
    dateFields.hidden = needed;
    doseField.hidden = needed;
    neededField.hidden = !needed;
    stockFields.hidden = !track.input.checked;
    warnDaysField.hidden = needed;
    warnStockField.hidden = !needed;
  };
  rhythm.addEventListener('change', update);
  track.input.addEventListener('change', update);
  update();

  return {
    content: [
      h('div', { class: 'columns' }, field(t('medName'), name), field(t('unit'), unit)),
      field(t('rhythm'), rhythm), weekdayField, dateFields, doseField, neededField, track.el, stockFields],
    values() {
      const values = {
        name: name.value.trim(),
        unit: unit.value,
        rhythm: rhythm.value,
        weekdays: weekdays.filter((d) => d.input.checked).map((d) => d.n),
        every: every.valueAsNumber,
        start: start.value,
        end: end.value || null,
        doses: {},
        track: track.input.checked,
      };
      if (!values.name) throw new FormError(t('medNameMissing'));
      if (values.rhythm === 'needed') {
        values.neededDose = readAmount(neededDose, t('neededDose'), { required: true, positive: true });
      } else {
        if (values.rhythm === 'weekdays' && !values.weekdays.length) throw new FormError(t('weekdaysMissing'));
        if (values.rhythm === 'interval' && !(Number.isInteger(values.every) && values.every > 0)) {
          throw new FormError(t('amountInvalid', t('everyDays')));
        }
        if (!values.start) throw new FormError(t('firstIntakeMissing'));
        if (values.end && values.end < values.start) throw new FormError(t('lastIntakeInvalid'));
        for (const { time, input } of doses) {
          const dose = readAmount(input, timeName(time));
          if (dose) values.doses[time.id] = dose;
        }
        if (!Object.keys(values.doses).length) throw new FormError(t('doseMissing'));
      }
      if (values.track) {
        // An unchanged stock isn't written back: it may have changed while the form was open.
        if (!item || stock.value !== shownStock) values.stock = readAmount(stock, t('stock'), { required: true });
        values.pack = readAmount(pack, t('packSize')) ?? 0;
        if (values.rhythm === 'needed') values.warnStock = readAmount(warnStock, t('warnStock'), { required: true });
        else values.warnDays = readAmount(warnDays, t('warnDays'), { required: true });
      }
      return values;
    },
  };
}

function timesForm(times) {
  const list = h('div', { class: 'times' });
  const addRow = ({ id = crypto.randomUUID(), label = '', time = '' } = {}) => {
    const row = h('div', { dataset: { id } },
      h('input', { type: 'time', step: 300, value: time, 'aria-label': t('timeOfDay') }),
      h('input', { type: 'text', value: label, 'aria-label': t('timeLabel'), placeholder: t('timeLabel') }),
      iconButton('close', t('removeTime'), () => row.remove()));
    list.append(row);
    return row;
  };
  times.forEach(addRow);
  return {
    content: [list, h('button', { type: 'button', class: 'button', onclick: () => addRow().querySelector('input').focus() },
      icon('plus'), t('addTime'))],
    values() {
      const result = [...list.children].map((row) => {
        const [time, label] = row.querySelectorAll('input');
        if (!time.value) throw new FormError(t('timeMissing'));
        return { id: row.dataset.id, time: time.value, label: label.value.trim() };
      });
      if (!result.length) throw new FormError(t('timeMissing'));
      return result;
    },
  };
}

/* ---------- Widget ---------- */

export default {
  type: 'medication',
  shareable: true,
  label: 'widgetMedication',
  icon: 'pill',
  header: true,
  scrollable: true,
  confirmRemove: 'medicationRemove',
  fields: [],
  async render({ body, data: store, setActions, id }) {
    let data = normalize(await store.get());
    let chosenDay = null; // null follows the current day
    let listOpen = false;

    /** Changes the latest stored data. The lock covers other tabs, so no intake gets lost. */
    const change = (fn) => navigator.locks.request(`medication:${id}`, async () => {
      const next = normalize(await store.get());
      const result = fn(next);
      await store.set(next);
      data = next;
      paint();
      return result;
    });

    const take = (day, items, dose) => guard(async () => {
      await change((d) => items.forEach((i) => med.record(d, day, i.med.id, i.key, dose ?? i.dose)));
      if (items.length > 1) {
        toast(t(dose === 0 ? 'skippedCount' : 'takenCount', items.length), {
          label: t('undo'),
          run: () => change((d) => items.forEach((i) => med.clear(d, day, i.key))),
        });
      }
    });

    async function editMed(item) {
      const form = medForm(item, data.times);
      await formDialog({
        title: t(item ? 'editMed' : 'addMed'),
        content: form.content,
        submit: t(item ? 'save' : 'add'),
        onSubmit: async () => {
          const values = form.values();
          await change((d) => {
            const current = d.meds.find((m) => m.id === item?.id);
            med.saveMed(d, { id: item?.id ?? crypto.randomUUID(), ...current, ...values }, today());
          });
        },
        extra: item && { label: t('delete'), run: async () => {
          const removed = await change((d) => {
            const index = d.meds.findIndex((m) => m.id === item.id);
            return index < 0 ? null : { index, med: d.meds.splice(index, 1)[0] };
          });
          if (removed) {
            toast(t('medDeleted', item.name), {
              label: t('undo'), run: () => change((d) => { d.meds.splice(removed.index, 0, removed.med); }),
            });
          }
        } },
      });
    }

    async function editTimes() {
      const form = timesForm(data.times);
      await formDialog({
        title: t('intakeTimes'),
        content: form.content,
        submit: t('save'),
        onSubmit: async () => {
          const times = form.values();
          await change((d) => {
            for (const old of d.times.filter((o) => !times.some((x) => x.id === o.id))) {
              const user = d.meds.find((m) => m.doses[old.id]);
              if (user) throw new FormError(t('timeInUse', timeName(old), user.name));
            }
            d.times = times.sort((a, b) => a.time.localeCompare(b.time));
          });
        },
      });
    }

    const addPack = (item) => guard(async () => {
      await change((d) => {
        const m = d.meds.find((x) => x.id === item.id);
        if (m) m.stock = med.round(m.stock + item.pack);
      });
      toast(t('packAdded', quantity(item.pack, item.unit), item.name), { label: t('undo'), run: () => change((d) => {
        const m = d.meds.find((x) => x.id === item.id);
        if (m) m.stock = Math.max(0, med.round(m.stock - item.pack));
      }) });
    });

    const packButton = (item) => item.pack > 0 && h('button', {
      type: 'button', class: 'button small', dataset: { key: `pack-${item.id}` }, 'data-tip': t('addPack'),
      'aria-label': `${t('addPack')}: ${item.name}`, onclick: () => addPack(item),
    }, t('addPackCount', number(item.pack)));

    // Right behind the name, so nothing has to make room for it.
    const editButton = (item) => iconButton('edit', t('editNamed', item.name), () => guard(() => editMed(item)), { class: 'icon-button edit' });
    const nameWithEdit = (item, name) => h('span', { class: 'med-name' }, name, editButton(item));

    function stockText(item) {
      const parts = [quantity(item.stock, item.unit)];
      const range = med.stockRange(data, item, today());
      if (range?.days === 0) parts.push(t('stockEmpty'));
      else if (range && range.days !== Infinity) parts.push(t('stockUntil', fullDay(range.until)));
      return parts.join(' · ');
    }

    function rhythmText(item) {
      if (item.rhythm === 'weekdays') {
        return [1, 2, 3, 4, 5, 6, 0].filter((n) => item.weekdays.includes(n)).map(weekdayName).join(', ');
      }
      if (item.rhythm === 'interval') return t('rhythmEvery', item.every);
      return t(`rhythm_${item.rhythm}`);
    }

    /** All intakes of a medication that is only taken when needed, by month. */
    function showHistory(item) {
      const months = Map.groupBy(med.neededHistory(data, item, today()), ({ day }) => day.slice(0, 7));
      return formDialog({
        title: item.name,
        className: 'med-history',
        content: [...months.values()].map((list) => h('section', {},
          h('h3', {}, new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(toDate(list[0].day)), h('span', {}, `${list.length} ×`)),
          h('ul', {}, list.map(({ day, at, dose }) => h('li', {}, h('span', {}, dayText(day)), h('span', {}, at ? clockText(at) : ''),
            h('span', {}, quantity(dose, item.unit))))))),
        note: t('medHistoryNote', med.KEEP_DAYS),
        submit: t('close'),
        cancel: false,
      });
    }

    function intakeRow(day, intake) {
      const { med: item, key, dose, entry } = intake;
      const taken = entry?.dose > 0;
      const { input, el } = checkbox(item.name, taken);
      input.dataset.key = key;
      input.id = `intake-${id}-${key}`;
      input.addEventListener('change', () => (input.checked
        ? take(day, [intake]) : guard(() => change((d) => med.clear(d, day, key)))));
      el.querySelector('span').className = 'label';
      el.dataset.tip = '';
      return h('li', { class: entry ? 'intake done' : 'intake' }, el, editButton(item),
        h('label', { class: 'dose', for: input.id }, entry && !taken ? t('skipped') : quantity(dose, item.unit)));
    }

    function paint() {
      const now = new Date();
      const current = toDay(now);
      const day = chosenDay ?? current;
      const isToday = day === current;
      const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const focused = body.contains(document.activeElement) ? document.activeElement.dataset.key : null;

      const asking = !data.consent && !data.meds.length;
      setActions(...(asking ? [] : actions));
      if (asking) {
        body.replaceChildren(h('div', { class: 'consent' },
          h('p', {}, h('strong', {}, t('medConsentTitle'))),
          h('ul', {}, ['medConsentWhat', 'medConsentWhere', 'medConsentBackup', 'medConsentDelete'].map((key) => h('li', {}, t(key)))),
          h('button', { type: 'button', class: 'button primary', onclick: () => guard(() => change((d) => { d.consent = Date.now(); })) }, t('medConsentAgree'))));
        return;
      }
      if (!data.meds.length) {
        body.replaceChildren(h('div', { class: 'empty' }, h('p', {}, t('medsEmpty')),
          h('button', { type: 'button', class: 'button', onclick: () => guard(() => editMed()) }, icon('plus'), t('addMed'))));
        return;
      }

      const show = (target) => { chosenDay = target >= today() ? null : target; paint(); };
      const parts = [h('div', { class: 'day-bar' },
        iconButton('back', t('previousDay'), () => show(addDays(day, -1)), { dataset: { key: 'previous' } }),
        h('strong', {}, isToday ? t('todayIs', dayText(day)) : dayText(day)),
        iconButton('next', t('nextDay'), () => show(addDays(day, 1)), { disabled: isToday, dataset: { key: 'next' } }))];

      const past = isToday && med.openPastDay(data, current);
      if (past) {
        parts.push(h('div', { class: 'notice' }, h('span', {}, `${dayText(past.day)}: ${plural('openIntakes', past.count)}`),
          h('button', { type: 'button', class: 'button small', dataset: { key: 'past' }, onclick: () => show(past.day) }, t('catchUp'))));
      }
      // What runs out in the next days comes first, everything else can wait below the intakes.
      const later = [];
      for (const item of data.meds.filter((m) => med.isLow(data, m, current))) {
        const isEmpty = med.stockRange(data, item, current)?.days === 0 || item.stock <= 0;
        const urgent = med.isUrgent(data, item, current);
        (urgent ? parts : later).push(h('div', { class: `notice low${isEmpty ? ' bad' : ''}${urgent ? '' : ' later'}` }, icon('warning'),
          h('span', {}, h('strong', {}, item.name), h('br'), stockText(item)), packButton(item)));
      }

      const groups = med.dayPlan(data, day);
      const allOpen = [];
      for (const { time, intakes } of groups) {
        const open = intakes.filter((i) => !i.entry);
        allOpen.push(...open);
        const due = open.length > 0 && isToday && time.time <= clock;
        parts.push(h('section', { class: `intakes${due ? ' due' : ''}`, 'aria-label': timeName(time) },
          h('h3', {}, h('span', {}, timeName(time)), due && h('em', {}, t('due')),
            open.length > 1 && h('button', { type: 'button', class: 'button small', dataset: { key: `all-${time.id}` }, onclick: () => take(day, open) }, t('takeAll'))),
          h('ul', {}, intakes.map((i) => intakeRow(day, i)))));
      }
      if (!groups.length) parts.push(h('p', { class: 'empty' }, t('nothingPlanned')));
      if (!isToday && allOpen.length) {
        parts.push(h('button', { type: 'button', class: 'button small', onclick: () => take(day, allOpen, 0) }, t('skipRest')));
      }

      const needed = data.meds.filter((m) => m.rhythm === 'needed');
      if (needed.length) {
        parts.push(h('section', { class: 'intakes' }, h('h3', {}, t('rhythm_needed')), h('ul', {}, needed.map((item) => {
          const keys = med.neededToday(data, item, day);
          const [last] = med.neededHistory(data, item, day);
          return h('li', {}, h('div', { class: 'needed' },
            h('span', { class: 'needed-name' }, nameWithEdit(item, h('span', { class: 'label', 'data-tip': true }, item.name)),
              last && h('button', { type: 'button', class: 'last-taken', dataset: { key: `history-${item.id}` }, 'data-tip': t('medHistory'), onclick: () => guard(() => showHistory(item)) },
                t('medLast', [nearDay(last.day), last.at && clockText(last.at)].filter(Boolean).join(', ')))),
            keys.length > 0 && h('button', { type: 'button', class: 'button small', dataset: { key: `undo-${item.id}` }, 'data-tip': t('undoLast'),
              'aria-label': `${t('undoLast')}: ${item.name}`,
              onclick: () => guard(() => change((d) => med.clear(d, day, keys.at(-1)))) }, `${keys.length} ×`),
            h('button', { type: 'button', class: 'button small', dataset: { key: `take-${item.id}` }, 'aria-label': `${t('take')}: ${item.name}`,
              onclick: () => take(day, [{ med: item, key: med.intakeKey(item.id, `needed-${Date.now()}`), dose: item.neededDose }]) },
            t('takeDose', quantity(item.neededDose, item.unit)))));
        }))));
      }

      parts.push(...later, h('details', { class: 'all-meds', open: listOpen, ontoggle: (e) => { listOpen = e.target.open; } },
        h('summary', { dataset: { key: 'list' } }, t('allMeds', data.meds.length)),
        h('ul', {}, data.meds.map((item) => {
          const next = item.rhythm !== 'needed' && item.rhythm !== 'daily' && med.nextDay(data, item, current);
          return h('li', {}, h('div', { class: 'med' },
            h('span', {}, nameWithEdit(item, h('strong', {}, item.name)),
              [rhythmText(item), next && t('nextOn', next === current ? t('today') : dayText(next))].filter(Boolean).join(' · '),
              item.track && h('br'), item.track && stockText(item)),
            item.track && packButton(item)));
        }))));

      body.replaceChildren(...parts);
      if (focused) body.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
    }

    const actions = [
      iconButton('plus', t('addMed'), () => guard(() => editMed())),
      iconButton('clock', t('intakeTimes'), () => guard(editTimes))];
    paint();

    // Day and "due" depend on the time.
    let timer;
    const tick = () => {
      timer = setTimeout(() => { paint(); tick(); }, 60050 - (Date.now() % 60000));
    };
    tick();
    const stop = store.onChange((value) => { data = normalize(value); paint(); });
    return () => { clearTimeout(timer); stop(); };
  },
};
