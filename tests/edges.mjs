import { start, ok, step } from './helpers.mjs';

/* Text of all widgets starts at the same distance from the edge, and what lies around it: grips, today, low stock. */
const { ctx, p, errors } = await start('edges', false, { grantOptional: true });
const W = (type) => p.locator(`.type-${type}`);

/** Replaces the board by one of each of these widgets. */
const fill = (stock) => p.evaluate(async (left) => {
  const store = await import(chrome.runtime.getURL('/lib/store.js'));
  const vault = await import(chrome.runtime.getURL('/lib/vault.js'));
  const day = new Date().toLocaleDateString('sv');
  const url = 'https://kalender.example/a.ics';
  const data = {
    medication: { consent: 1, times: [{ id: 'm', label: 'Morgens', time: '08:00' }], log: {}, meds: [
      { id: '1', name: 'Vitamin D', unit: 'tablet', rhythm: 'daily', doses: { m: 1 }, start: day, since: day, track: true, stock: left, pack: 60, warnDays: 14 }] },
    habits: { habits: [{ id: 'a', name: 'Lesen', rhythm: 'daily' }, { id: 'b', name: 'Yoga', rhythm: 'daily' }], log: {} },
    calendar: { calendars: [{ url, name: 'Privat', color: 'blue' }] },
    feeds: {}, pomodoro: null, parking: { sessions: [] }, tools: null,
  };
  const widgets = {};
  const items = [];
  const content = {};
  Object.keys(data).forEach((type, i) => {
    const id = crypto.randomUUID();
    widgets[id] = { ...store.createWidget(type), id };
    items.push({ id, col: i % 3, span: 1 });
    if (data[type]) content[id] = data[type];
  });
  await store.importBoard({ app: 'cubbydeck', version: 2, board: { settings: {}, widgets, profiles: [{ id: 'one', name: 'A', icon: 'home', layouts: { 3: items }, base: 3 }] }, data: content });
  const at = (h) => new Date(`${day}T${h}`).getTime();
  await vault.writeCache('calendars', { [url]: { at: Date.now(), name: 'Privat', from: '2020-01-01', to: '2040-01-01', details: [{ title: 'Chorprobe', place: '' }], events: [[0, at('23:50'), at('23:59')]] } });
}, stock);
const load = async (stock) => {
  await fill(stock);
  await p.reload();
  await W('calendar').locator('.event').first().waitFor();
  await W('parking').locator('.parking-top > *').first().waitFor();
  await p.mouse.move(700, 3);
  await p.waitForTimeout(250);
};
/** Distance of the text, or of an element without text, from the edge of the widget. */
const left = (locator) => locator.first().evaluate((el) => {
  const range = document.createRange();
  range.selectNodeContents(el);
  const box = el.matches('button, input, .event') || !el.textContent.trim() ? el : range;
  return Math.round(box.getBoundingClientRect().left - el.closest('.widget').getBoundingClientRect().left);
});

await load(9);
await step('text starts at the same edge', async () => {
  const parts = {
    'intake time': W('medication').locator('h3 span'), intake: W('medication').locator('.intakes input'), habit: W('habits').locator('.habit input'),
    day: W('calendar').locator('.event-day'), 'empty feeds': W('feeds').locator('.empty p'), phase: W('pomodoro').locator('.pomodoro-head > *'),
    bar: W('pomodoro').locator('.pomodoro-bar'), 'main button': W('pomodoro').locator('.pomodoro-controls .button'), parking: W('parking').locator('.none'),
  };
  for (const [name, locator] of Object.entries(parts)) ok(await left(locator) === 24, name, await left(locator));
  const tab = await W('tools').locator('.tool-tabs button').first().evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return Math.round(range.getBoundingClientRect().left - el.closest('.widget').getBoundingClientRect().left);
  });
  ok(tab === 24 && !(await W('tools').locator('.tool-select').isVisible()), 'tools keep their tabs', tab);
});

await step('grips', async () => {
  const hidden = await p.locator('.widget .grip').evaluateAll((all) => all.filter((el) => getComputedStyle(el).opacity === '0' || !el.checkVisibility()).length);
  ok(hidden === 0, 'always visible', hidden);
});

await step('today', async () => {
  const now = W('calendar').locator('.day.now');
  const color = (locator, pseudo) => locator.evaluate((el, x) => getComputedStyle(el, x).backgroundColor, pseudo);
  const circle = await color(now, '::before');
  ok(circle !== 'rgba(0, 0, 0, 0)', 'has a filled circle', circle);
  const gaps = await now.evaluate((el) => {
    const cell = el.getBoundingClientRect();
    const size = parseFloat(getComputedStyle(el, '::before').height);
    const middle = (cell.height - 6) / 2; // of the number, which has 6px below it
    return [el.querySelector('i').getBoundingClientRect().top - cell.top - middle - size / 2, middle - size / 2];
  });
  ok(gaps.every((x) => x >= 0), 'which fits above the dots', gaps.join());
  const other = W('calendar').locator('.day:not(.now)').nth(9);
  await other.click();
  await p.mouse.move(700, 3);
  ok(await other.getAttribute('aria-pressed') === 'true' && await color(other) !== circle && await color(now, '::before') === circle, 'differs from the chosen day');
  ok(await W('habits').locator('.week .today').count() === 3, 'a column of the habits');
});

await step('low stock', async () => {
  const order = () => W('medication').evaluate((el) => {
    const notice = el.querySelector('.notice.low');
    const intakes = el.querySelector('.intakes');
    return [notice.classList.contains('later'), Boolean(intakes.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING)].join();
  });
  ok(await order() === 'true,true', 'for nine days: small and below the intakes', await order());
  ok(await W('medication').getByRole('button', { name: /Neue Packung/ }).first().textContent() === 'Packung + 60', 'the button says what it adds');
  await load(2);
  ok(await order() === 'false,false', 'for two days: first', await order());
  await load(0);
  ok(await order() === 'false,false' && await W('medication').locator('.notice.bad').count() === 1, 'empty: first and red');
});

ok(!errors.length, 'no errors', errors.join());
await ctx.close();
