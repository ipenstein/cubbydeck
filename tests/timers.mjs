import { start, ok, step } from './helpers.mjs';

const { ctx, p, errors } = await start('timers');
const worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
await worker.evaluate(() => {
  globalThis.spied = [];
  const create = chrome.notifications.create.bind(chrome.notifications);
  chrome.notifications.create = (id, options) => { globalThis.spied.push({ id, ...options }); return create(id, options); };
});
const spied = () => worker.evaluate(() => globalThis.spied.filter((x) => x.id.startsWith('timer-')));
const shown = () => worker.evaluate(async () => Object.keys(await chrome.notifications.getAll()).filter((id) => id.startsWith('timer-')));
const until = async (fn) => { for (let i = 0; i < 40; i += 1) { if (await fn()) return true; await p.waitForTimeout(100); } return false; };
const stored = () => p.evaluate(async () => (await import(chrome.runtime.getURL('/lib/timers.js'))).read());
/** Moves the end of all running timers to the given time from now. */
const endIn = (ms) => p.evaluate(async (ms) => {
  const { change } = await import(chrome.runtime.getURL('/lib/timers.js'));
  await change((list) => { for (const x of list) if (!x.over) x.end = Date.now() + ms; });
}, ms);
const clock = p.locator('.type-clock');
const pills = clock.locator('.timer');
const input = clock.getByRole('textbox', { name: 'Timer stellen' });
const openForm = async () => { await clock.hover(); await clock.getByRole('button', { name: 'Timer stellen' }).click(); await input.waitFor(); };
const menuItem = (name) => p.locator('.menu.popup:popover-open').getByRole('button', { name });

await step('set', async () => {
  ok(await clock.locator('.timer-form').isHidden() && await clock.locator('.timers').isHidden(), 'the clock looks as before');
  await openForm();
  ok(await input.evaluate((el) => el === document.activeElement), 'ready to type');
  await input.fill('Tee');
  await input.press('Enter');
  ok(await clock.getByRole('alert').textContent() !== '' && await pills.count() === 0, 'explains what to type');
  await input.fill('4 Tee');
  await input.press('Enter');
  await pills.first().waitFor();
  ok(await input.isHidden() && /^0[34]:\d\dTee$/.test(await pills.first().textContent()), 'minutes with a note', await pills.first().textContent());
  await openForm();
  await clock.getByRole('button', { name: '30 Min.' }).click();
  await until(async () => await pills.count() === 2);
  const later = new Date(Date.now() + 2 * 3600000);
  const text = `${String(later.getHours()).padStart(2, '0')}:${String(later.getMinutes()).padStart(2, '0')}`;
  await openForm();
  await input.fill(`${text} Losgehen`);
  await input.press('Enter');
  await until(async () => await pills.count() === 3);
  ok(await pills.nth(2).textContent() === `${text} UhrLosgehen` && await pills.nth(2).locator('.progress-ring').count() === 0, 'a time of day, the next one first', (await pills.allTextContents()).join());
  await openForm();
  await input.press('Escape');
  ok(await input.isHidden(), 'Escape closes the form');
  const raw = await p.evaluate(async () => JSON.stringify((await chrome.storage.local.get('timers')).timers));
  ok(!raw.includes('Tee'), 'encrypted');
  ok(await worker.evaluate(() => chrome.alarms.get('timer-next')) !== undefined, 'has an alarm');
});

await step('menu', async () => {
  const [{ end }] = await stored();
  await pills.first().click();
  await menuItem('5 Minuten länger').click();
  await until(async () => (await stored())[0].end === end + 300000);
  ok((await stored())[0].end === end + 300000, 'longer');
  await pills.nth(1).click();
  await menuItem('Beenden').click();
  await until(async () => await pills.count() === 2);
  ok(!(await pills.allTextContents()).some((x) => x.startsWith('29') || x.startsWith('30')), 'end', (await pills.allTextContents()).join());
  await p.reload();
  await pills.nth(1).waitFor();
  ok(await pills.count() === 2, 'still there after a reload');
});

await step('time is up', async () => {
  await pills.nth(1).click();
  await menuItem('Beenden').click();
  await until(async () => await pills.count() === 1);
  await endIn(600);
  await clock.locator('.timer.over').waitFor();
  ok(await until(async () => (await spied()).length === 1), 'notifies');
  const [note] = await spied();
  ok(note?.title === 'Tee' && note.requireInteraction && note.buttons.length === 2 && (await pills.first().textContent()).startsWith('Zeit ist um'), 'with the note, until it is closed', JSON.stringify(note));
  await p.waitForTimeout(700);
  ok((await spied()).length === 1, 'only once');
  await worker.evaluate((id) => chrome.notifications.onButtonClicked.dispatch(id, 0), note.id);
  ok(await until(async () => (await shown()).length === 0 && await clock.locator('.timer.over').count() === 0), 'its first button makes it longer');
  const [again] = await stored();
  ok(Math.abs(again.end - Date.now() - 300000) < 5000, 'from now on', String(again.end - Date.now()));
  await endIn(300);
  ok(await until(async () => (await spied()).length === 2), 'and it rings again');
  await worker.evaluate((id) => chrome.notifications.onButtonClicked.dispatch(id, 1), note.id);
  ok(await until(async () => await pills.count() === 0 && (await shown()).length === 0), 'its second button ends it');
});

await step('without an open board', async () => {
  await openForm();
  await input.fill('10 Wäsche');
  await input.press('Enter');
  await pills.first().waitFor();
  await p.goto('about:blank');
  await worker.evaluate(async () => {
    const { timers } = await chrome.storage.local.get('timers');
    globalThis.kept = Boolean(timers);
    const real = Date.now;
    Date.now = () => real() + 11 * 60000;
    chrome.alarms.onAlarm.dispatch({ name: 'timer-next' });
  });
  ok(await until(async () => (await spied()).some((x) => x.title === 'Wäsche')), 'the alarm rings');
  ok(await worker.evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length) === 1, 'with a sound');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
