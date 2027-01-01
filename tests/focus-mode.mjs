import { start, ok, step, ICON } from './helpers.mjs';
import { readFileSync } from 'node:fs';

const { ctx, p, errors } = await start('focus-mode');
const widget = p.locator('#board .type-pomodoro');
const stage = p.locator('.focus-stage');
const card = stage.locator('.focus-card');
const board = p.locator('#board');
const wait = (ms = 700) => p.waitForTimeout(ms);
const enter = async () => { await widget.getByRole('button', { name: 'Fokusmodus' }).click(); await wait(); };
const stored = () => p.evaluate(async () => (await chrome.storage.local.get('pomodoro')).pomodoro);
const rest = () => p.evaluate(() => ['#board', '#toolbar'].every((x) => { const el = document.querySelector(x); return el.inert && getComputedStyle(el).visibility === 'hidden'; }));

await step('prepare', async () => {
  await p.getByRole('button', { name: 'Widget hinzufügen' }).click();
  await p.locator('#add-menu').getByRole('button', { name: 'Pomodoro', exact: true }).click();
  await wait(1700);
});

await step('enter', async () => {
  const names = await p.evaluate(() => { const list = []; const old = document.startViewTransition.bind(document); document.startViewTransition = (fn) => { list.push(1); return old(fn); }; globalThis.transitions = list; return 0; });
  ok(names === 0, 'counts the transitions');
  await enter();
  const box = await card.boundingBox();
  ok(Math.abs(box.x + box.width / 2 - 750) < 2 && Math.abs(box.y + box.height / 2 - 450) < 2, 'in the middle of the window', JSON.stringify(box));
  ok(await rest(), 'nothing else can be seen or reached');
  ok(await p.evaluate(() => globalThis.transitions.length) === 1 && await p.evaluate(() => ![...document.querySelectorAll('*')].some((x) => x.style.viewTransitionName)), 'animated, nothing is left behind');
  ok(await card.getByRole('button', { name: 'Starten' }).evaluate((el) => el === document.activeElement), 'ready to start');
  ok((await card.locator('.pomodoro-time').textContent()) === '25:00', 'the time');
});

await step('use', async () => {
  await p.keyboard.press('Enter');
  await card.getByText(/^24:5\d$/).waitFor().catch(() => {});
  ok(/^24:5\d$/.test(await card.locator('.pomodoro-time').textContent()) && (await stored()).endsAt !== null, 'runs', await card.locator('.pomodoro-time').textContent());
  ok(await card.locator('circle.done').evaluate((el) => Number(el.style.strokeDashoffset)) < 1, 'the ring fills up');
  await card.getByRole('button', { name: 'Regen' }).click();
  await wait(300);
  ok((await stored()).sound === 'rain' && await card.getByLabel('Lautstärke').isVisible(), 'sounds');
  const height = (await card.boundingBox()).height;
  await card.getByRole('button', { name: 'Regen' }).click();
  await wait(300);
  ok(Math.abs((await card.boundingBox()).height - height) < 1, 'the card keeps its size');
  await p.evaluate(async () => { const { pomodoro } = await chrome.storage.local.get('pomodoro'); await chrome.storage.local.set({ pomodoro: { ...pomodoro, endsAt: Date.now() + 400 } }); });
  await wait(1200);
  ok(await card.getByText('Kurze Pause').isVisible(), 'goes on to the break');
});

await step('leave', async () => {
  await p.keyboard.press('Escape');
  await wait();
  ok(await stage.count() === 0 && await board.isVisible() && !await rest(), 'Escape brings the board back');
  ok(await widget.getByRole('button', { name: 'Fokusmodus' }).evaluate((el) => el === document.activeElement), 'and the focus');
  await enter();
  await stage.getByRole('button', { name: 'Fokusmodus beenden' }).click();
  await wait();
  ok(await stage.count() === 0 && await board.isVisible(), 'so does the button');
  await enter();
  await p.evaluate(() => { const leave = () => document.querySelector('.focus-buttons button:last-child')?.click(); leave(); leave(); });
  await wait();
  ok(await stage.count() === 0, 'clicking twice does no harm');
});

await step('quick search', async () => {
  await p.evaluate(async () => { const s = await import(chrome.runtime.getURL('/lib/store.js')); const w = Object.values(s.getState().widgets).find((x) => x.type === 'notes'); await s.setData(w.id, 'Milch kaufen'); });
  await enter();
  await p.keyboard.press('Control+k');
  await p.locator('.quick-input input').fill('milch');
  await wait(300);
  await p.keyboard.press('Escape');
  await wait(300);
  ok(await stage.count() === 1, 'Escape closes only the search');
  await p.keyboard.press('Control+k');
  await p.locator('.quick-input input').fill('milch');
  await wait(300);
  await p.keyboard.press('Enter');
  await wait();
  ok(await stage.count() === 0 && await p.locator('.widget.type-notes').isVisible(), 'a note on the board ends it');
});

await step('image behind it', async () => {
  await p.evaluate(async (image) => {
    const { board: b } = await chrome.storage.local.get('board');
    Object.assign(b.settings, { background: 'image', surface: 'paper' });
    await chrome.storage.local.set({ backgroundImage: image, board: { ...b, by: 'x' } });
  }, `data:image/png;base64,${readFileSync(ICON, 'base64')}`);
  await wait();
  await enter();
  ok(await stage.evaluate((el) => el.classList.contains('blurred') && getComputedStyle(el).backgroundImage.includes('url("blob:')), 'is blurred');
  await p.keyboard.press('Escape');
  await wait();
});

await step('without motion, small windows, removed widget', async () => {
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.setViewportSize({ width: 340, height: 420 });
  await p.evaluate(() => { document.documentElement.dataset.text = 'large'; });
  const before = await p.evaluate(() => globalThis.transitions.length);
  await enter();
  ok(await p.evaluate(() => globalThis.transitions.length) === before, 'no animation if the system asks for that');
  ok(await stage.evaluate((el) => el.scrollWidth <= el.clientWidth) && await card.evaluate((el) => [...el.querySelectorAll('.pomodoro-ring, .pomodoro-controls')].every((x) => x.scrollWidth <= x.clientWidth)), 'fits');
  await card.getByRole('button', { name: 'Regen' }).scrollIntoViewIfNeeded();
  const y = await card.getByRole('button', { name: 'Regen' }).boundingBox();
  ok(y.y >= 0 && y.y + y.height <= 420, 'everything can be reached', JSON.stringify(y));
  await p.evaluate(async () => {
    const { board: b } = await chrome.storage.local.get('board');
    const [id] = Object.values(b.widgets).filter((w) => w.type === 'pomodoro').map((w) => w.id);
    delete b.widgets[id];
    await chrome.storage.local.set({ board: { ...b, by: 'other' } });
  });
  await wait();
  ok(await stage.count() === 0 && await board.isVisible(), 'ends when another tab removes the widget');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
