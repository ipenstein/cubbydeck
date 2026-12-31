import { start, ok, step, overlaps } from './helpers.mjs';

const { ctx, p, errors } = await start('pomodoro');
const worker = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const widget = p.locator('.type-pomodoro');
const dialog = p.locator('dialog[open]');
const time = widget.locator('.pomodoro-time');
const press = async (name) => {
  await widget.getByRole('button', { name, exact: true }).click();
  await p.waitForTimeout(250);
};
const stored = () => p.evaluate(async () => (await chrome.storage.local.get('pomodoro')).pomodoro);
/** Moves the end of the running phase, as if time had passed. */
const endIn = (ms) =>
  p.evaluate(async (ms) => {
    const { pomodoro } = await chrome.storage.local.get('pomodoro');
    await chrome.storage.local.set({ pomodoro: { ...pomodoro, endsAt: Date.now() + ms } });
  }, ms);
const badge = () => worker.evaluate(() => chrome.action.getBadgeText({}));
const notifications = async () => Object.keys(await worker.evaluate(() => chrome.notifications.getAll()));
/** What is really playing. Only asks, the background has to do the rest. */
const audio = () =>
  worker.evaluate(async () => {
    const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
    return contexts.length ? chrome.runtime.sendMessage({ target: 'audio' }) : null;
  });

await step('timer', async () => {
  await p.getByRole('button', { name: 'Widget hinzufügen' }).click();
  await p.locator('#add-menu').getByRole('button', { name: 'Pomodoro', exact: true }).click();
  await p.waitForTimeout(300);
  ok((await time.textContent()) === '25:00', 'starts with 25 minutes');
  await press('Starten');
  await p.waitForTimeout(1100);
  ok(/^24:5[789]$/.test(await time.textContent()), 'runs', await time.textContent());
  ok((await badge()) === '25', 'minutes on the icon', await badge());
  ok((await worker.evaluate(() => chrome.alarms.getAll())).length === 2, 'the background wakes up for the end');
  await press('Anhalten');
  const paused = await time.textContent();
  await p.waitForTimeout(1200);
  ok((await time.textContent()) === paused, 'pauses');
  ok((await badge()) === '' && (await worker.evaluate(() => chrome.alarms.getAll())).length === 0, 'nothing left in the background');
  await press('Fortsetzen');
  const other = await ctx.newPage();
  await other.goto('chrome://newtab/');
  await other.waitForTimeout(400);
  ok(await other.locator('.type-pomodoro').getByRole('button', { name: 'Anhalten' }).isVisible(), 'other tabs show the same timer');
  await other.close();
});

await step('end with an open tab', async () => {
  await endIn(700);
  await p.waitForTimeout(1500);
  ok(await widget.getByText('Kurze Pause').isVisible(), 'goes on to the break');
  ok((await time.textContent()) === '05:00' && (await stored()).endsAt === null, 'which waits');
  ok((await widget.locator('.pomodoro-rounds .done').count()) === 1, 'one round done');
  const first = await notifications();
  ok(first.length === 1, 'notifies', JSON.stringify(first));
  ok((await audio())?.state === 'running', 'bell can be heard', JSON.stringify(await audio()));
});

await step('every end notifies', async () => {
  const [before] = await notifications();
  await press('Starten');
  await endIn(500);
  await p.waitForTimeout(1200);
  const after = await notifications();
  ok(after.length === 1 && after[0] !== before, 'a new one instead of an update', JSON.stringify([before, after]));
  ok(await widget.getByText('Fokus', { exact: true }).isVisible(), 'after the break it is time to focus');
});

await step('end without an open tab', async () => {
  await press('Starten');
  await p.goto('about:blank');
  await worker.evaluate(async () => {
    const { pomodoro } = await chrome.storage.local.get('pomodoro');
    await chrome.storage.local.set({ pomodoro: { ...pomodoro, endsAt: Date.now() + 1200 } });
  });
  await p.waitForTimeout(3500);
  const { phase } = await worker.evaluate(async () => (await chrome.storage.local.get('pomodoro')).pomodoro);
  ok(phase === 'short', 'the background ends the phase', phase);
  ok((await notifications()).length === 1, 'and notifies');
  await p.goto('chrome://newtab/');
  await p.waitForTimeout(400);
  ok((await widget.locator('.pomodoro-rounds .done').count()) === 2, 'second round done');
});

await step('sound', async () => {
  await press('Regen');
  await p.waitForTimeout(700);
  let now = await audio();
  ok(now?.playing === 'rain' && now.state === 'running', 'rain plays', JSON.stringify(now));
  await p.goto('about:blank');
  await p.waitForTimeout(300);
  ok((await audio())?.playing === 'rain', 'goes on after leaving the page');
  await p.goto('chrome://newtab/');
  await p.waitForTimeout(400);
  ok((await widget.getByRole('button', { name: 'Regen' }).getAttribute('aria-pressed')) === 'true', 'button shows it');
  await press('Meer');
  await p.waitForTimeout(1500);
  ok((await audio())?.playing === 'sea', 'changes to the sea');
  await widget.getByLabel('Lautstärke').fill('20');
  await p.waitForTimeout(200);
  ok((await stored()).volume === 0.2, 'volume');
  await press('Starten');
  now = await audio();
  ok(now?.playing === null, 'quiet during a running break', JSON.stringify(now));
  await press('Abschnitt überspringen');
  await press('Starten');
  ok((await audio())?.playing === 'sea', 'back for the focus time');
  await press('Anhalten');
  ok((await audio())?.playing === null, 'silent when paused');
  await press('Fortsetzen');
  ok((await audio())?.playing === 'sea', 'back when resumed');
  await press('Zurücksetzen');
  ok((await audio())?.playing === null, 'silent after a reset');
  await press('Meer');
  ok((await audio())?.playing === 'sea', 'can be turned on without the timer');
  await press('Meer');
  ok((await audio())?.playing === null && !(await widget.getByLabel('Lautstärke').isVisible()), 'off');
});

await step('recordings', async () => {
  const all = await p.evaluate(async () => {
    const { SOUNDS } = await import(chrome.runtime.getURL('/lib/pomodoro.js'));
    const context = new OfflineAudioContext(2, 1, 48000);
    return Promise.all(SOUNDS.filter((x) => x !== 'noise').map(async (name) => {
      const buffer = await context.decodeAudioData(await (await fetch(chrome.runtime.getURL(`/sounds/${name}.ogg`))).arrayBuffer());
      const [left, right] = [buffer.getChannelData(0), buffer.getChannelData(1)];
      const rms = Math.sqrt(left.reduce((sum, x) => sum + x * x, 0) / left.length);
      let [biggest, differs] = [0, false];
      for (let i = 1; i < left.length; i += 1) { biggest = Math.max(biggest, Math.abs(left[i] - left[i - 1])); differs ||= Math.abs(left[i] - right[i]) > 0.01; }
      return { name, seconds: buffer.duration, rms, seam: Math.abs(left[0] - left.at(-1)) <= biggest, differs };
    }));
  });
  ok(all.length === 7 && all.every((x) => x.seconds > 25 && x.rms > 0.06 && x.rms < 0.16 && x.seam && x.differs), 'same loudness, no seam, stereo', JSON.stringify(all));
  for (const [label, name] of [['Bach', 'stream'], ['Wald', 'forest'], ['Wind', 'wind'], ['Feuer', 'fire'], ['Café', 'cafe'], ['Weißes Rauschen', 'noise']]) {
    await press(label);
    await p.waitForTimeout(500);
    ok((await audio())?.playing === name, `plays: ${name}`);
  }
  await widget.getByRole('button', { name: 'Regen' }).click();
  await widget.getByRole('button', { name: 'Wald' }).click();
  await widget.getByRole('button', { name: 'Meer' }).click();
  await p.waitForTimeout(1500);
  ok((await audio())?.playing === 'sea', 'the last one counts when changing quickly');
  await press('Meer');
  await p.waitForTimeout(300);
  ok((await audio())?.playing === null, 'off again');
});

await step('settings', async () => {
  await press('Zurücksetzen').catch(() => {});
  await widget.getByRole('button', { name: 'Widget einstellen' }).click();
  await dialog.getByLabel('Fokuszeit (Minuten)').fill('0');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  ok(await dialog.getByText('muss zwischen 1 und 180 liegen').isVisible(), 'range is checked');
  await dialog.getByLabel('Fokuszeit (Minuten)').fill('50');
  await dialog.getByLabel('Fokuszeiten bis').fill('2');
  await dialog.getByLabel('automatisch starten').check();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(400);
  ok((await time.textContent()) === '50:00' && (await widget.locator('.pomodoro-rounds i').count()) === 2, 'applies at once', await time.textContent());
  await press('Starten');
  await endIn(400);
  await p.waitForTimeout(1000);
  ok((await stored()).phase === 'short' && (await stored()).endsAt !== null, 'break starts by itself');
  ok((await overlaps(p)) === 0, 'no overlaps');
});

await step('removing', async () => {
  await press('Regen');
  await widget.getByRole('button', { name: 'Widget entfernen' }).click();
  await p.waitForTimeout(600);
  const { endsAt, sound } = await stored();
  ok(endsAt === null && sound === null && (await badge()) === '', 'stops timer and sound');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
