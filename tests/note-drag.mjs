import { start, ok, step, overlaps } from './helpers.mjs';

const { ctx, p, errors } = await start('note-drag');
const wait = (ms = 450) => p.waitForTimeout(ms);
const layout = () => p.evaluate(async () => {
  const s = await import(chrome.runtime.getURL('/lib/store.js'));
  const { parse, nameOf } = await import(chrome.runtime.getURL('/lib/notes.js'));
  const result = {};
  for (const w of Object.values(s.getState().widgets)) {
    if (w.type === 'notes') result[w.id] = parse(await s.getData(w.id)).map((x) => nameOf(x)).join();
  }
  return result;
});
const note = (name, more = {}) => ({ id: name, title: name, text: `Text ${name}`, color: '', code: false, ...more });
/** Two notes widgets, one below the clock in each of the first columns. */
const [a, b] = await p.evaluate(async ([one, two]) => {
  const s = await import(chrome.runtime.getURL('/lib/store.js'));
  const [a, b, clock] = ['notes', 'notes', 'clock'].map((type) => s.createWidget(type));
  await s.setData(a.id, one);
  await s.setData(b.id, two);
  await s.update((d) => {
    d.widgets = { [clock.id]: clock, [a.id]: a, [b.id]: b };
    for (const count of Object.keys(d.layouts)) {
      d.layouts[count] = [{ id: clock.id, col: 0, span: 1 }, { id: a.id, col: 0, span: 1 }, { id: b.id, col: Math.min(1, count - 1), span: 1 }];
    }
  });
  return [a.id, b.id];
}, [{ notes: [note('A1', { color: 'green' }), note('A2'), note('A3')] }, { notes: [note('B1'), note('B2')] }]);
await wait();
const widget = (id) => p.locator(`.widget[data-id="${id}"]`);
const sheet = (id, name) => widget(id).locator(`[data-note]`, { has: p.locator(`button:text-is("${name}")`) });
const undo = async () => { await p.locator('.toast').last().getByRole('button', { name: 'Rückgängig' }).click(); await wait(); };
const middle = async (locator, share = 0.5) => { const o = await locator.boundingBox(); return [o.x + o.width / 2, o.y + o.height * share]; };
async function drag(from, to, before = async () => {}) {
  await p.mouse.move(...from);
  await p.mouse.down();
  await p.mouse.move(from[0] + 10, from[1] + 10, { steps: 3 });
  await p.mouse.move(...to, { steps: 12 });
  await wait(150);
  await before();
  await p.mouse.up();
  await wait();
}

await step('to another widget', async () => {
  ok(await widget(a).evaluate((el) => el.classList.contains('bare')), 'new notes have no header');
  await drag(await middle(sheet(a, 'A1'), 0.3), await middle(sheet(b, 'B1'), 0.2), async () => ok(await sheet(b, 'B1').evaluate((el) => el.classList.contains('drop-before')), 'shows where'));
  let now = await layout();
  ok(now[a] === 'A2,A3' && now[b] === 'A1,B1,B2', 'moves', JSON.stringify(now));
  ok(await sheet(b, 'A1').evaluate((el) => el.classList.contains('colored')), 'keeps its color');
  await undo();
  now = await layout();
  ok(now[a] === 'A1,A2,A3' && now[b] === 'B1,B2', 'undo', JSON.stringify(now));
});

await step('to the board', async () => {
  const handle = widget(a).locator('.sheet.open .sheet-head > .icon');
  await p.evaluate(async (id) => (await import(chrome.runtime.getURL('/lib/store.js'))).update((d) => { d.widgets[id].config.scheme = 'dark'; }), a);
  await wait();
  await drag(await middle(handle), [1300, 300], async () => {
    ok(await p.locator('.ghost .sheet').evaluate((el) => getComputedStyle(el).colorScheme) === 'dark', 'looks the same while it is dragged');
    ok(await p.locator('.spot').count() === 1, 'shows the spot');
    ok(await p.evaluate(() => getSelection().toString()) === '', 'selects no text', await p.evaluate(() => getSelection().toString()));
  });
  const now = await layout();
  const added = Object.keys(now).find((id) => id !== a && id !== b);
  ok(now[a] === 'A1,A2' && now[added] === 'A3', 'the open note becomes a widget', JSON.stringify(now));
  ok(await p.locator('.spot').count() === 0 && (await widget(added).boundingBox()).x > 1000 && await overlaps(p) === 0, 'at the pointer');
  ok(await widget(added).getByRole('textbox', { name: 'Titel' }).inputValue() === 'A3', 'and shows its title');
  ok(await widget(added).evaluate((el) => getComputedStyle(el).colorScheme) === 'dark', 'and keeps the color scheme');
  await undo();
  const back = await layout();
  ok(Object.keys(back).length === 2 && back[a] === 'A1,A2,A3', 'undo', JSON.stringify(back));
  const from = await middle(sheet(a, 'A1'), 0.3);
  await drag(from, [1300, 300], () => p.keyboard.press('Escape'));
  ok((await layout())[a] === 'A1,A2,A3' && await p.locator('.spot').count() === 0, 'Escape cancels');
});

await step('widget into widget', async () => {
  await widget(b).hover();
  const grip = await middle(widget(b).locator('.grip'));
  await drag(grip, await middle(widget(a), 0.6), async () => {
    ok(await widget(a).evaluate((el) => el.classList.contains('drop-into')), 'marks the target');
    ok(await widget(b).first().evaluate((el) => getComputedStyle(el).visibility) === 'hidden', 'and no place beside it');
  });
  let now = await layout();
  ok(Object.keys(now).length === 1 && now[a] === 'A1,A2,B1,B2,A3', 'joins the stack below which the open note stays', JSON.stringify(now));
  await undo();
  now = await layout();
  ok(now[a] === 'A1,A2,A3' && now[b] === 'B1,B2' && await overlaps(p) === 0, 'undo', JSON.stringify(now));
  await widget(b).hover();
  const box = await widget(a).boundingBox();
  await drag(await middle(widget(b).locator('.grip')), await middle(widget(a), 0.6), () => p.keyboard.press('Escape'));
  ok(await widget(b).isVisible() && (await layout())[b] === 'B1,B2' && await overlaps(p) === 0, 'Escape brings it back');
  await widget(b).hover();
  await drag(await middle(widget(b).locator('.grip')), [box.x + 100, box.y + box.height + 60]);
  now = await layout();
  ok(Object.keys(now).length === 2 && (await widget(b).boundingBox()).x === box.x && now[a] === 'A1,A2,A3', 'below it, it stays a widget', JSON.stringify(now));
});

await step('plain notes', async () => {
  await p.evaluate(async ([a, b]) => {
    const s = await import(chrome.runtime.getURL('/lib/store.js'));
    await s.setData(a, 'eins');
    await s.setData(b, 'zwei');
  }, [a, b]);
  await p.reload();
  await widget(b).locator('.note-view').waitFor();
  await wait();
  await widget(b).hover();
  await drag(await middle(widget(b).locator('.grip')), await middle(widget(a), 0.6));
  const now = await layout();
  ok(Object.keys(now).length === 1 && now[a] === 'zwei,eins', 'two single ones form a stack', JSON.stringify(now));
  await p.reload();
  await widget(a).locator('.sheet').first().waitFor();
  ok((await layout())[a] === 'zwei,eins', 'survives a reload');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
