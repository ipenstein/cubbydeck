import { start, ok, step, contents } from './helpers.mjs';

const { ctx, p, errors } = await start('encryption');
const notes = p.locator('.type-notes');
const raw = () => p.evaluate(async () => JSON.stringify(await chrome.storage.local.get(null)));
const noteId = await p.evaluate(async () => Object.values((await chrome.storage.local.get('board')).board.widgets).find((w) => w.type === 'notes').id);
const type = async (page, text) => {
  await page.locator('.type-notes .note-view, .type-notes .notes').locator('visible=true').first().click();
  await page.locator('.notes').fill(text);
};
const reload = async () => {
  await p.reload();
  await p.waitForTimeout(500);
};

await step('records of earlier versions', async () => {
  await p.evaluate((id) => chrome.storage.local.set({ [`data:${id}`]: { value: 'Altbestand äöü €', by: 'x' } }), noteId);
  ok((await raw()).includes('Altbestand'), 'plain before');
  await reload();
  ok(!(await raw()).includes('Altbestand') && (await raw()).includes('"box"'), 'encrypted after the start');
  ok((await contents(p))[noteId] === 'Altbestand äöü €', 'and still complete');
  ok((await notes.textContent()).includes('Altbestand äöü €'), 'shown');
});

await step('writing', async () => {
  await type(p, 'Geheimer Text');
  await p.waitForTimeout(600);
  ok(!(await raw()).includes('Geheimer') && (await contents(p))[noteId] === 'Geheimer Text', 'stored encrypted');
  const big = 'ä'.repeat(400000);
  await type(p, big);
  await p.waitForTimeout(900);
  ok((await contents(p))[noteId] === big, 'large contents');
  // Encrypting takes different times, the last change has to win nevertheless.
  const last = await p.evaluate(async (id) => {
    const { setData, getData } = await import(chrome.runtime.getURL('/lib/vault.js'));
    await Promise.all(Array.from({ length: 30 }, (_, i) => setData(id, 'x'.repeat((30 - i) * 20000) + i)));
    return (await getData(id)).replace(/x+/, '');
  }, noteId);
  ok(last === '29', 'keeps the order of changes', last);
});

await step('closing a tab while typing', async () => {
  for (const text of ['Eins', 'Zwei', 'Drei']) {
    const tab = await ctx.newPage();
    await tab.goto('chrome://newtab/');
    await tab.waitForSelector('.type-notes .note-view');
    await tab.waitForTimeout(300);
    await type(tab, `Letzter Satz ${text}`);
    await tab.close();
    await p.waitForTimeout(500);
    ok((await contents(p))[noteId] === `Letzter Satz ${text}`, `nothing is lost: ${text}`, (await contents(p))[noteId]?.slice(0, 40));
  }
  const waiting = await p.evaluate(async () => Object.keys(await chrome.storage.session.get(null)).filter((k) => k.startsWith('late:')));
  ok(!waiting.length, 'nothing stays in memory', waiting.join());
  const shown = { text: await notes.locator('.notes').inputValue(), view: await notes.locator('.note-view').textContent() };
  ok(shown.text === 'Letzter Satz Drei', 'other tab shows it', JSON.stringify(shown).slice(0, 200));
});

await step('place of the weather', async () => {
  await ctx.route('**/api.open-meteo.com/**', (route) => route.fulfill({
    json: { current: { temperature_2m: 7, weather_code: 0, is_day: 1 },
      daily: { temperature_2m_max: [9], temperature_2m_min: [2], precipitation_probability_max: [10] } },
    headers: { 'access-control-allow-origin': '*' },
  }));
  // As earlier versions have stored it
  await p.evaluate(async () => {
    const { board } = await chrome.storage.local.get('board');
    Object.values(board.widgets).find((w) => w.type === 'clock').config.place = { name: 'Musterstadt', lat: 51.23, lon: 7.65 };
    await chrome.storage.local.set({ board: { ...board, by: 'x' }, weather: { '51.23,7.65,celsius': { time: 0, value: {} } }, feeds: { 'https://example.org/feed': { at: 0, items: [] } } });
  });
  await reload();
  await p.locator('.weather-now').waitFor();
  const secret = /Musterstadt|51\.23|7\.65|example\.org\/feed/;
  ok(!secret.test(await raw()), 'neither the board nor the caches contain it', (await raw()).match(secret)?.[0]);
  ok((await p.locator('.weather').textContent()).includes('Musterstadt'), 'still shown');
  const other = await ctx.newPage();
  await other.goto('chrome://newtab/');
  await other.locator('.weather-now').waitFor();
  // Several changes at once, seen from another tab
  await p.evaluate(async () => {
    const store = await import(chrome.runtime.getURL('/lib/store.js'));
    await Promise.all(['teal', 'red', 'pink'].map((color) => store.update((s) => { Object.values(s.widgets).find((w) => w.type === 'clock').color = color; })));
  });
  await other.waitForTimeout(400);
  ok((await other.locator('.type-clock').getAttribute('data-color')) === 'pink' && (await other.locator('.weather').textContent()).includes('Musterstadt'), 'other tab follows and keeps it');
  await other.close();
  const exported = await p.evaluate(async () => JSON.stringify(await (await import(chrome.runtime.getURL('/lib/store.js'))).exportBoard()));
  ok(exported.includes('Musterstadt'), 'backup contains it');
});

let backup;
await step('backup', async () => {
  backup = await p.evaluate(async () => {
    const store = await import(chrome.runtime.getURL('/lib/store.js'));
    return JSON.stringify(await store.exportBoard());
  });
  ok(JSON.parse(backup).data[noteId] === 'Letzter Satz Drei', 'contains the contents in readable form');
});

await step('lost key', async () => {
  const before = await p.evaluate(async (id) => (await chrome.storage.local.get(`data:${id}`))[`data:${id}`].box.text, noteId);
  await p.goto('about:blank');
  await p.goto('chrome://newtab/');
  await p.evaluate(() => new Promise((resolve, reject) => {
    const r = indexedDB.deleteDatabase('vault');
    r.onsuccess = resolve;
    r.onerror = reject;
  }));
  await reload();
  ok(await notes.getByText('lässt sich nicht entschlüsseln').isVisible(), 'says so instead of showing an empty note');
  const refused = await p.evaluate(async (id) => {
    const { setData } = await import(chrome.runtime.getURL('/lib/vault.js'));
    return setData(id, 'neu').then(() => 'written', (e) => e.constructor.name);
  }, noteId);
  const after = await p.evaluate(async (id) => (await chrome.storage.local.get(`data:${id}`))[`data:${id}`].box.text, noteId);
  ok(refused === 'LockedError' && before === after, 'and never overwrites it', refused);
  await notes.hover();
  await notes.getByRole('button', { name: 'Widget entfernen' }).click();
  await p.waitForTimeout(300);
  ok((await notes.count()) === 0, 'can be removed');
  await p.evaluate(async (text) => {
    const store = await import(chrome.runtime.getURL('/lib/store.js'));
    await store.importBoard(store.parseBackup(text));
  }, backup);
  await reload();
  ok((await notes.textContent()).includes('Letzter Satz Drei') && !(await raw()).includes('Letzter Satz'), 'a backup brings everything back, encrypted');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
