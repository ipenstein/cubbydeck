import { start, ok, step, overlaps } from './helpers.mjs';

const { ctx, p, errors } = await start('text-size');
const dialog = p.locator('dialog[open]');
const wait = (ms = 300) => p.waitForTimeout(ms);
const open = async () => {
  await p.locator('#toolbar').getByRole('button', { name: 'Einstellungen' }).click();
  await wait();
};
const size = (selector, page = p) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).fontSize);
const all = async () => [await size('.type-notes h2'), await size('.view-tiles .label'), await size('.clock-time')].join();

await step('sizes', async () => {
  ok(await all() === '16px,14px,52px', 'medium is the default', await all());
  await open();
  const choice = dialog.getByLabel('Schriftgröße');
  ok(await choice.inputValue() === 'medium', 'so the settings say');
  await choice.selectOption('small');
  await wait();
  ok(await all() === '14px,12.25px,52px', 'small, previewed at once', await all());
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  await wait();
  ok(await all() === '16px,14px,52px', 'gone after cancelling');
  await open();
  await choice.selectOption('large');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await wait();
  ok(await all() === '18px,15.75px,52px', 'large', await all());
  ok(await overlaps(p) === 0, 'the widgets make room');
  await p.reload();
  await p.waitForSelector('.widget');
  ok(await size('.type-notes h2') === '18px', 'survives a reload');
  const popup = await ctx.newPage();
  await popup.goto(`chrome-extension://${await p.evaluate(() => chrome.runtime.id)}/popup.html`);
  ok(await size('body', popup) === '18px', 'also in the popup');
  await popup.close();
});

await step('everything fits', async () => {
  await p.evaluate(async () => {
    const store = await import(chrome.runtime.getURL('/lib/store.js'));
    await store.update((s) => {
      for (const type of ['habits', 'pomodoro', 'tools', 'snippets', 'medication', 'feeds', 'parking']) {
        const widget = store.createWidget(type);
        s.widgets[widget.id] = widget;
        for (const items of Object.values(s.layouts)) items.push({ id: widget.id, col: 0, span: 1 });
      }
    });
    const habits = Object.values(store.getState().widgets).find((w) => w.type === 'habits').id;
    await store.setData(habits, { habits: [{ id: 'h', name: 'Spaziergang', rhythm: 'daily' }], log: {} });
  });
  for (const textSize of ['small', 'medium', 'large']) {
    await p.evaluate(async (value) => {
      const store = await import(chrome.runtime.getURL('/lib/store.js'));
      await store.update((s) => { Object.assign(s.settings, { textSize: value, columnWidth: 240 }); });
    }, textSize);
    await wait(500);
    const wide = await p.evaluate(() => [...document.querySelectorAll('.widget-body')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.parentElement.className));
    ok(!wide.length && await overlaps(p) === 0, `narrow widgets, ${textSize}`, wide.join(' | '));
    await open();
    const tabs = await dialog.locator('.tabs').evaluate((el) => [el.scrollWidth, el.clientWidth]);
    const rows = await dialog.locator('.accents input').evaluateAll((list) => new Set(list.slice(1).map((el) => Math.round(el.getBoundingClientRect().top))).size);
    ok(tabs[0] <= tabs[1] && rows === 1, `tabs and colors of the settings, ${textSize}`, `${tabs} ${rows}`);
    await p.keyboard.press('Escape');
    await wait();
  }
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
