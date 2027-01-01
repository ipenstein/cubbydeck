/* What differs in Firefox. Everything else is the same code as in Chrome and tested there. */
import { HOME, start, wait } from './browser.mjs';

const J = JSON.stringify;
let failed = 0;
function ok(condition, message, details = '') {
  console.log((condition ? 'ok   ' : 'FAIL ') + message, condition ? '' : details);
  failed += condition ? 0 : 1;
}
/** Every part has a browser of its own, so they can run at the same time. */
async function part(name, fn, prefs) {
  let p;
  try {
    p = await start(prefs);
    await p.open();
    await fn(p);
    const problems = await p.problems();
    ok(!problems.length, `${name}: no errors`, J(problems));
  } catch (e) {
    ok(false, name, e.message);
  } finally {
    await p?.close();
  }
}
const addWidgets = (p, ...types) => p.evaluate(async (list) => {
  const store = await load('/lib/store.js');
  await store.update((s) => {
    for (const type of list) {
      const widget = store.createWidget(type);
      s.widgets[widget.id] = widget;
      for (const items of Object.values(s.layouts)) items.unshift({ id: widget.id, col: 0, span: 1 });
    }
  });
}, types);

const board = () => part('board', async (p) => {
  await p.evaluate(async () => {
    const add = (parentId, title, url) => chrome.bookmarks.create({ parentId, title, url });
    for (const name of ['GitHub', 'Heise', 'Wetter', 'MDN']) await add('toolbar_____', name, `https://${name.toLowerCase()}.example/`);
    const { id } = await add('toolbar_____', 'Lesen');
    for (const name of ['Zeitung', 'Blog']) await add(id, name, `https://${name.toLowerCase()}.example/`);
    await chrome.storage.local.clear();
  });
  await p.open();
  const first = await p.evaluate(async () => ({
    titles: [...document.querySelectorAll('.widget h2')].map((x) => x.textContent), icon: document.querySelector('.favicon').textContent,
    tips: document.querySelectorAll('.welcome > li').length, chrome: document.body.innerText.includes('Chrome'),
  }));
  ok(first.titles.includes('Lesen') && first.icon === 'G', 'new board with bookmarks, their icons are letters', J(first));
  ok(first.tips === 5 && !first.chrome, 'welcome widget leaves out what only Chrome has', J(first));

  const all = await p.evaluate(async () => Object.keys((await load('/widgets/index.js')).WIDGETS));
  await addWidgets(p, ...all);
  await wait(1200);
  const empty = await p.evaluate(async () => [...document.querySelectorAll('.widget')].filter((w) => !w.querySelector('.widget-body').childElementCount).map((w) => w.className));
  ok(all.length === 13 && !empty.length, 'all types of widgets appear', J([all, empty]));

  const moved = await p.evaluate(async () => {
    const { moveEntry } = await load('/lib/bookmark-edit.js');
    const names = async (id) => (await chrome.bookmarks.getChildren(id)).map((x) => x.title).join();
    const [entry] = await chrome.bookmarks.search({ title: 'GitHub' });
    const [folder] = await chrome.bookmarks.search({ title: 'Lesen' });
    const result = [];
    for (const [parent, index] of [['toolbar_____', 2], ['toolbar_____', 0], [folder.id, 1]]) {
      await moveEntry(entry, parent, index);
      result.push(await names(parent));
    }
    return result;
  });
  ok(moved[0].startsWith('Heise,GitHub,Wetter') && moved[1].startsWith('GitHub,Heise') && moved[2] === 'Zeitung,GitHub,Blog', 'bookmarks land where they are dropped', J(moved));

  await p.evaluate(async () => {
    const store = await load('/lib/store.js');
    const { id } = Object.values(store.getState().widgets).find((w) => w.type === 'notes');
    await store.setData(id, 'geheim äöü');
  });
  await p.open();
  const note = await p.evaluate(async () => ({
    text: [...document.querySelectorAll('.type-notes')].some((x) => x.innerText.includes('geheim äöü')), raw: JSON.stringify(await chrome.storage.local.get(null)).includes('geheim'),
  }));
  ok(note.text && !note.raw, 'contents are kept and encrypted', J(note));
  const height = await p.evaluate(async () => {
    const text = [...document.querySelectorAll('.type-notes textarea')][0];
    const view = text.closest('.widget').querySelector('.note-view');
    (view.checkVisibility() ? view : text).click();
    text.focus();
    const before = text.offsetHeight;
    text.value = 'Zeile\n'.repeat(12);
    text.dispatchEvent(new Event('input', { bubbles: true }));
    return [before, text.offsetHeight, text.scrollHeight];
  });
  ok(height[1] > height[0] + 20 && height[2] <= height[1] + 1, 'the field of a note grows with its text', J(height));
});

const search = () => part('quick search', async (p) => {
  await p.evaluate(async () => { await chrome.bookmarks.create({ parentId: 'toolbar_____', title: 'Kochbuch', url: 'https://kochbuch.example/' }); });
  await p.evaluate(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyK', key: 'k', altKey: true, bubbles: true, cancelable: true })); });
  await wait(600);
  const found = await p.evaluate(async () => {
    const input = document.querySelector('dialog.quick-search input');
    input.value = 'koch';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => { setTimeout(r, 500); });
    return document.querySelector('dialog.quick-search').innerText;
  });
  ok(found.includes('Kochbuch'), 'finds bookmarks', found);
  const shortcut = await p.evaluate(async () => (await chrome.commands.getAll()).map((c) => c.shortcut));
  ok(shortcut.includes('Alt+K'), 'has its shortcut', J(shortcut));
});

const notifications = () => part('notifications', async (p) => {
  const shown = () => p.evaluate(async () => Object.values(await chrome.notifications.getAll()).map((x) => x.title));
  await addWidgets(p, 'pomodoro');
  await p.evaluate(async () => { await (await load('/lib/timers.js')).add({ name: 'Nudeln', clock: false, start: Date.now(), end: Date.now() + 1500 }); });
  await wait(4000);
  ok((await shown()).includes('Nudeln'), 'a timer notifies', J(await shown()));
  await p.evaluate(async () => {
    await (await load('/lib/pomodoro.js')).change((s) => {
      s.sound = 'sea';
      s.endsAt = Date.now() + 2000;
    });
  });
  await wait(5000);
  const state = await p.evaluate(async () => ({ state: await (await load('/lib/pomodoro.js')).read(), badge: await chrome.action.getBadgeText({}) }));
  ok((await shown()).length === 2 && state.state.phase !== 'focus', 'the pomodoro timer notifies', J([await shown(), state]));
  await p.evaluate(async () => {
    await (await load('/lib/pomodoro.js')).change((s) => {
      s.sound = 'rain';
      s.muted = false;
      s.phase = 'focus';
      s.endsAt = Date.now() + 1500000;
    });
  });
  await wait(38000);
  const playing = await p.evaluate(async () => chrome.runtime.sendMessage({ target: 'audio' }));
  ok(await p.background() === 'running' && playing?.playing === 'rain', 'sound goes on after the time at which Firefox unloads idle pages', J([await p.background(), playing]));
}, { 'media.autoplay.default': 0 });

const weather = () => part('weather', async (p) => {
  const place = { name: 'Testort', lat: 50, lon: 8 };
  await p.evaluate(async (where) => {
    window.calls = [];
    window.fetch = async (url) => {
      window.calls.push(String(url));
      const body = url.includes('geocoding') ? { results: [{ name: 'Testort', latitude: 50, longitude: 8, country: 'Land' }] } : {
        current: { temperature_2m: 7, weather_code: 1, is_day: 1 }, daily: { temperature_2m_max: [9], temperature_2m_min: [2], precipitation_probability_max: [40] },
      };
      return new Response(JSON.stringify(body));
    };
    const store = await load('/lib/store.js');
    await store.update((s) => { Object.values(s.widgets).find((w) => w.type === 'clock').config.place = where; });
  }, place);
  await wait(800);
  const before = await p.evaluate(async () => [document.querySelector('.weather')?.innerText, window.calls.length]);
  ok(/Zustimmung|consent/.test(before[0]) && before[1] === 0, 'sends nothing without consent and asks for it', J(before));
  await p.click('.weather button');
  await wait(1200);
  const after = await p.evaluate(async () => [document.querySelector('.weather').innerText, window.calls.length, await chrome.permissions.contains({ data_collection: ['locationInfo'] })]);
  ok(after[0].includes('7°') && after[1] === 1 && after[2], 'shows the weather after the click', J(after));

  await p.evaluate(async () => { await chrome.permissions.remove({ data_collection: ['locationInfo'] }); window.calls.length = 0; });
  await p.evaluate(async () => { document.querySelector('.type-clock :is([aria-label="Widget einstellen"], [aria-label="Widget settings"])').click(); });
  await wait(600);
  await p.evaluate(async () => { document.querySelector('dialog[open] .with-button input').value = 'Testort'; });
  await p.click('dialog[open] .with-button button');
  await wait(900);
  const found = await p.evaluate(async () => [document.querySelector('dialog[open] .with-button ~ label, dialog[open] .stack select')?.textContent, window.calls.length]);
  ok(found[1] === 1 && found[0]?.includes('Testort'), 'the place search asks, too', J(found));
});

const parking = () => part('tab parking', async (p) => {
  await p.grant(['tabs', 'tabGroups']);
  const result = await p.evaluate(async () => {
    const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
    const parked = await load('/lib/parking.js');
    const ids = [];
    for (const name of ['a', 'b']) ids.push((await chrome.tabs.create({ url: `https://example.com/${name}`, active: false })).id);
    const groupId = await chrome.tabs.group({ tabIds: ids });
    await chrome.tabGroups.update(groupId, { title: 'Reise', color: 'green' });
    await pause(1500);
    const tabs = await parked.parkableTabs();
    const session = await parked.toSession(tabs);
    await parked.closeTabs(tabs);
    await parked.openSession(session);
    await pause(800);
    return { urls: tabs.map((x) => x.url), groups: (await chrome.tabGroups.query({})).map((x) => `${x.title} ${x.color}`) };
  });
  ok(result.groups.join() === 'Reise green' && result.urls.length === 2, 'parks tabs with their group and opens them again', J(result));
});

const pomodoro = () => part('pomodoro', async (p) => {
  await addWidgets(p, 'pomodoro');
  await wait(600);
  // Every step: what to click, what has to be there afterwards, whether other widgets glide
  const steps = await p.evaluate(async () => {
    const button = (...names) => [...document.querySelectorAll('.type-pomodoro button')].find((b) => names.includes(b.getAttribute('aria-label')));
    const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
    const result = [];
    const run = async (name, act, selector) => {
      const before = document.querySelectorAll('#board > .widget').length;
      act();
      let moving = 0;
      for (let i = 0; i < 40; i += 1) {
        await pause(20);
        moving = Math.max(moving, document.getAnimations().filter((a) => a.effect.target?.matches?.('#board > .widget') && a.effect.getKeyframes().some((k) => 'top' in k)).length);
      }
      const el = document.querySelector(selector);
      const left = document.getAnimations().filter((a) => a.effect.target?.matches?.('.widget, .pill, #board, #toolbar, .focus-stage')).length;
      result.push({ name, there: Boolean(el?.checkVisibility({ opacityProperty: true })), opacity: el && getComputedStyle(el).opacity, moving, left, before });
    };
    await run('to pill', () => button('Minimieren', 'Minimize').click(), '#toolbar .pill');
    await run('from pill', () => document.querySelector('.pill-time').click(), '#board > .type-pomodoro');
    await run('focus', () => button('Fokusmodus', 'Focus mode').click(), '.focus-stage');
    await run('end of focus', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), '#board > .type-pomodoro');
    return result;
  });
  for (const s of steps) ok(s.there && s.opacity === '1' && !s.left && (!s.name.includes('pill') || s.moving > 0), `pomodoro ${s.name}: fades over and leaves nothing behind`, J(s));
});

const parts = { pomodoro, board, search, notifications, weather, parking };
await Promise.all(Object.entries(parts).filter(([name]) => name.includes(process.argv[2] ?? '')).map(([, run]) => run()));
process.exitCode = failed ? 1 : 0;
