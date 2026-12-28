import { start, ok, step, contents, overlaps } from './helpers.mjs';

const { ctx, p, errors } = await start('habits');
const d = p.locator('dialog[open]');
const w = p.locator('.type-habits');
const btn = (l, name) => l.getByRole('button', { name, exact: true });
const stored = async () => Object.values(await contents(p)).find((x) => x?.habits);
const at = async (time) => {
  await p.clock.setFixedTime(new Date(time));
  await p.reload();
  await p.waitForTimeout(500);
};
const pause = () => p.waitForTimeout(250);
const row = (name) => w.locator('li', { hasText: name });
const dot = (name, day) => row(name).locator('.week button').nth(day); // 0 is Monday
const pressed = async (name) => (await row(name).locator('.week button').evaluateAll((all) => all.map((b) => Number(b.getAttribute('aria-pressed') === 'true')))).join('');
const add = async (name, rhythm, more) => {
  await btn(w.locator('header'), 'Gewohnheit hinzufügen').click();
  await d.getByLabel('Name').fill(name);
  if (rhythm) await d.getByLabel('Rhythmus').selectOption(rhythm);
  await more?.();
  await btn(d, 'Hinzufügen').click();
  await pause();
};

await at('2026-12-24T09:00:00'); // a Thursday

await step('add', async () => {
  await btn(p, 'Widget hinzufügen').click();
  await p.locator('#add-menu').getByRole('button', { name: 'Gewohnheiten', exact: true }).click();
  await p.waitForTimeout(400);
  ok(await w.getByText('Noch keine Gewohnheiten').isVisible(), 'empty state');
  await btn(w.locator('.empty'), 'Gewohnheit hinzufügen').click();
  await btn(d, 'Hinzufügen').click();
  ok(await d.getByText('Gib einen Namen ein').isVisible(), 'name required');
  await d.getByLabel('Rhythmus').selectOption('weekdays');
  await d.getByLabel('Name').fill('Sport');
  await btn(d, 'Hinzufügen').click();
  ok(await d.getByText('mindestens einen Wochentag').isVisible(), 'weekday required');
  await d.getByLabel('Mo', { exact: true }).check();
  await d.getByLabel('Do', { exact: true }).check();
  await btn(d, 'Hinzufügen').click();
  await pause();
  await add('Lesen');
  await add('Schwimmen', 'weekly', () => d.getByLabel('Wie oft pro Woche').selectOption('2'));
  ok((await stored()).habits.map((x) => x.name).join() === 'Sport,Lesen,Schwimmen', 'three habits');
});

await step('tick', async () => {
  await row('Lesen').getByRole('checkbox').check();
  await pause();
  ok((await pressed('Lesen')) === '0001000', 'checkbox fills today', await pressed('Lesen'));
  ok((await stored()).log['2026-12-24'].length === 1, 'stored for today');
  await dot('Lesen', 3).click();
  await pause();
  ok(!(await row('Lesen').getByRole('checkbox').isChecked()), 'circle of today clears the checkbox');
  await dot('Lesen', 0).click();
  await pause();
  ok((await pressed('Lesen')) === '1000000', 'a missed day can be added');
  ok(await dot('Lesen', 4).isDisabled(), 'tomorrow is disabled');
  await dot('Schwimmen', 1).click();
  await pause();
  ok(await row('Schwimmen').getByText('1/2').isVisible(), 'goal per week');
  ok((await row('Sport').locator('.off').count()) === 5, 'days off');
});

await step('keyboard keeps its place', async () => {
  await dot('Lesen', 2).focus();
  await p.keyboard.press('Enter');
  await pause();
  ok(await dot('Lesen', 2).evaluate((el) => el === document.activeElement), 'focus stays');
  ok((await pressed('Lesen')) === '1010000', 'enter ticks');
});

await step('weeks', async () => {
  ok(await btn(w, 'Nächste Woche').isDisabled(), 'no future weeks');
  await btn(w, 'Vorherige Woche').click();
  ok(/14\..*20\.12\./.test(await w.locator('.day-bar').textContent()), 'dates of the week', await w.locator('.day-bar').textContent());
  ok((await w.getByRole('checkbox').count()) === 0 && (await pressed('Lesen')) === '0000000', 'last week is empty and has no checkbox');
  await dot('Lesen', 6).click();
  await pause();
  ok((await stored()).log['2026-12-20'].length === 1, 'last week can be filled in');
  await btn(w, 'Nächste Woche').click();
  ok(await w.getByText('Diese Woche').isVisible(), 'back to this week');
});

await step('a new day', async () => {
  await row('Lesen').getByRole('checkbox').check();
  await pause();
  await at('2026-12-25T00:01:00');
  ok(!(await row('Lesen').getByRole('checkbox').isChecked()) && (await pressed('Lesen')) === '1011000', 'empty checkbox, yesterday kept', await pressed('Lesen'));
  await at('2026-12-28T08:00:00');
  ok((await pressed('Lesen')) === '0000000', 'a new week on Monday');
  await at('2026-12-24T09:00:00');
});

await step('edit and delete', async () => {
  const edit = async (name) => {
    await row(name).hover();
    await btn(w, `„${name}“ bearbeiten`).click();
  };
  await edit('Lesen');
  await d.getByLabel('Name').fill('Buch lesen');
  await btn(d, 'Speichern').click();
  await pause();
  ok((await pressed('Buch lesen')) === '1011000', 'renaming keeps the history');
  await edit('Buch lesen');
  await btn(d, 'Löschen').click();
  await pause();
  ok((await w.locator('li').count()) === 2 && !(await stored()).log['2026-12-20'], 'deleted with its history');
  await btn(p.locator('.toasts'), 'Rückgängig').click();
  await pause();
  ok((await pressed('Buch lesen')) === '1011000' && (await w.locator('li').nth(1).textContent()).includes('Buch lesen'), 'undo restores history and place');
});

await step('two tabs', async () => {
  const other = await ctx.newPage();
  await other.clock.setFixedTime(new Date('2026-12-24T09:00:00'));
  await other.goto('chrome://newtab/');
  await other.waitForTimeout(500);
  await other.locator('.type-habits li', { hasText: 'Sport' }).getByRole('checkbox').check();
  await other.waitForTimeout(400);
  ok(await row('Sport').getByRole('checkbox').isChecked(), 'other tabs follow');
  await other.close();
});

await step('widths', async () => {
  for (const width of [340, 700, 1100, 1500]) {
    await p.setViewportSize({ width, height: 900 });
    await p.waitForTimeout(400);
    const fits = await w.evaluate((el) => {
      const names = [...el.querySelectorAll('.weekday-names > *')].map((x) => x.getBoundingClientRect().left);
      return [...el.querySelectorAll('li .week')].every((week) => [...week.children].every((x, i) => Math.abs(x.getBoundingClientRect().left - names[i]) < 1))
        && [...el.querySelectorAll('.widget-body *')].every((x) => x.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1);
    });
    ok(fits, `aligned at ${width}`);
    ok(!(await overlaps(p)), `no overlap at ${width}`);
  }
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
