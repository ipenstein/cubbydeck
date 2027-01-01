/*
 * Makes the pictures for the Chrome Web Store with invented example data:
 *   node store/make-images.mjs de|en|art      needs the packages of tests/, see README.md
 * Writes store/images/<language>-1.png to -5.png (1280 x 800), or with "art" the promo tile and icons/128.png.
 */
import http from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { start } from '../tests/helpers.mjs';

const OUT = path.join(import.meta.dirname, 'images');
const what = process.argv[2] ?? 'de';
const FONTS = '/mnt/c/Windows/Fonts';
const WEIGHTS = [['segoeuil', 300], ['segoeui', 400], ['seguisb', 600], ['segoeuib', 700]].filter(([f]) => existsSync(`${FONTS}/${f}.ttf`));

/* Example websites, all served from here, with a letter as icon */
const COLORS = ['#c2410c', '#0f766e', '#1d4ed8', '#7e22ce', '#be123c', '#4d7c0f', '#0369a1', '#a16207'];
const hash = (text) => [...text].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
const letters = new Map(); // host -> first letter of its title
const web = http.createServer((request, response) => {
  const host = request.headers.host.replace(/:.*/, '');
  if (request.url === '/icon.svg') {
    response.setHeader('content-type', 'image/svg+xml');
    response.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${COLORS[hash(host) % 8]}"/><text x="16" y="23" font-family="sans-serif" font-weight="700" font-size="20" text-anchor="middle" fill="#fff">${letters.get(host) ?? host[0].toUpperCase()}</text></svg>`);
    return;
  }
  response.setHeader('content-type', 'text/html');
  response.end(`<link rel="icon" type="image/svg+xml" href="/icon.svg"><title>${host}</title>`);
});
await new Promise((resolve) => web.listen(0, '127.0.0.1', resolve));

const de = what !== 'en';
const L = (german, english) => (de ? german : english);
const { ctx, p } = await start('store', false, {
  grantOptional: true, viewport: { width: 1280, height: 800 }, locale: L('de-DE', 'en-GB'), colorScheme: 'dark',
  extra: [`--lang=${L('de', 'en-GB')}`, `--host-resolver-rules=MAP *.example 127.0.0.1:${web.address().port}`],
  env: { ...process.env, LANGUAGE: L('de', 'en_GB') },
});

async function useFont(page) {
  for (const [file, weight] of WEIGHTS) {
    await page.evaluate(async ([data, w]) => {
      const font = new FontFace('Store', Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), { weight: String(w) });
      document.fonts.add(await font.load());
    }, [readFileSync(`${FONTS}/${file}.ttf`, 'base64'), weight]);
  }
  await page.addStyleTag({ content: ':root { font-family: Store, system-ui, sans-serif !important; }' });
}

const LOGO = '<rect x="1" y="1" width="30" height="30" rx="7" fill="#12737a"/><rect x="7" y="7" width="8" height="18" rx="2" fill="#fff"/><rect x="17" y="7" width="8" height="7" rx="2" fill="#ffc46b"/><rect x="17" y="16" width="8" height="9" rx="2" fill="#fff"/>';

if (what === 'art') {
  const page = await ctx.newPage();
  // The store wants 96 px of artwork with a transparent margin of 16 px.
  await page.setViewportSize({ width: 128, height: 128 });
  await page.setContent(`<style>body{margin:0}svg{display:block;margin:16px}</style><svg width="96" height="96" viewBox="1 1 30 30">${LOGO}</svg>`);
  await page.screenshot({ path: path.join(import.meta.dirname, '../icons/128.png'), omitBackground: true });
  await page.setViewportSize({ width: 440, height: 280 });
  const tile = (x, y, w, h, fill = 'rgb(255 255 255 / 14%)') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${fill}"/>`;
  await page.setContent(`<style>body{margin:0;width:440px;height:280px;overflow:hidden;background:radial-gradient(circle at 100% 0%,#1b6f75,transparent 60%),radial-gradient(circle at 90% 110%,#2b4f7d,transparent 60%),#0b3d43}svg{position:absolute;inset:0}div{position:absolute;left:34px;top:88px;display:flex;align-items:center;gap:18px;color:#fff;font-size:42px;font-weight:600;letter-spacing:-.5px}div svg{position:static}</style>
    <svg width="440" height="280">${tile(346, -30, 90, 84)}${tile(346, 68, 90, 150, '#ffc46b')}${tile(346, 232, 90, 90)}${tile(34, 232, 150, 90)}${tile(198, 232, 134, 90)}${tile(34, -50, 108, 90)}${tile(156, -50, 176, 90)}</svg>
    <div><svg width="64" height="64" viewBox="1 1 30 30">${LOGO}</svg>CubbyDeck</div>`);
  await useFont(page);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT, 'promo-440x280.png') });
} else {
  const NOW = new Date('2027-05-12T09:41:00').getTime(); // ahead, so the timer can't end
  await p.clock.setFixedTime(NOW);
  const site = (name) => `http://${name}.example/`;
  const folders = [
    [L('Lesen', 'Reading'), [[L('Morgenblatt', 'Morning Paper'), 'morgenblatt'], [L('Bibliothek', 'Library'), 'bibliothek'], [L('Langlesen', 'Long Reads'), 'langlesen']]],
    [L('Küche', 'Kitchen'), [[L('Rezepte', 'Recipes'), 'rezepte'], [L('Brot backen', 'Baking bread'), 'brot'], [L('Wochenmarkt', 'Farmers market'), 'markt']]],
    [L('Reisen', 'Travel'), [[L('Fahrplan', 'Timetable'), 'fahrplan'], [L('Hütten', 'Mountain huts'), 'huetten'], [L('Karten', 'Maps'), 'karten']]],
  ];
  const top = [['Mail', 'mail'], [L('Kalender', 'Calendar'), 'kalender'], [L('Musik', 'Music'), 'musik'], [L('Fotos', 'Photos'), 'fotos'], ['Design', 'design'], [L('Projekte', 'Projects'), 'projekte'], [L('Wetterkarte', 'Weather map'), 'wetterkarte'], [L('Garten', 'Garden'), 'garten']];
  const pages = [...top, ...folders.flatMap(([, x]) => x)];
  for (const [title, host] of pages) letters.set(`${host}.example`, title[0]);
  const hosts = pages.map(([, host]) => host);
  const visitor = await ctx.newPage();
  for (const host of hosts) {
    await visitor.goto(site(host));
    await visitor.waitForTimeout(120);
  }
  await visitor.close();
  const ids = await p.evaluate(async ([bar, sub]) => {
    for (const [title, url] of bar) await chrome.bookmarks.create({ parentId: '1', title, url });
    const result = [];
    for (const [title, items] of sub) {
      const { id } = await chrome.bookmarks.create({ parentId: '1', title });
      for (const [name, url] of items) await chrome.bookmarks.create({ parentId: id, title: name, url });
      result.push(id);
    }
    return result;
  }, [top.map(([n, h]) => [n, site(h)]), folders.map(([n, x]) => [n, x.map(([m, h]) => [m, site(h)])])]);

  await ctx.route('**/api.open-meteo.com/**', (route) => route.fulfill({
    json: { current: { temperature_2m: 18, weather_code: 2, is_day: 1 }, daily: { temperature_2m_max: [21], temperature_2m_min: [11], precipitation_probability_max: [10] } },
    headers: { 'access-control-allow-origin': '*' },
  }));

  const place = { name: L('Freiburg', 'Oxford'), lat: 48, lon: 7.85 };
  const photo = (name) => `data:image/jpeg;base64,${readFileSync(path.join(import.meta.dirname, `wallpapers/${name}.jpg`), 'base64')}`;
  /** One picture of two, divided by a slanted line. */
  const halves = async (left, right) => {
    const page = await ctx.newPage();
    await page.setViewportSize({ width: 1280, height: 800 });
    const url = (image) => `data:image/png;base64,${image.toString('base64')}`;
    await page.setContent(`<style>body{margin:0;overflow:hidden}img,svg{position:absolute;inset:0}.right{clip-path:polygon(700px 0,100% 0,100% 100%,580px 100%)}path{stroke:#fff;stroke-width:5;filter:drop-shadow(0 0 8px #0006)}</style>
      <img src="${url(left)}"><img class="right" src="${url(right)}"><svg width="1280" height="800"><path d="M700 -5 580 805"/></svg>`);
    await page.waitForTimeout(300);
    const result = await page.screenshot();
    await page.close();
    return result;
  };
  let opened = [];
  /** columns: lists of [type, config, content, title] */
  const show = async (number, settings, columns, scheme, then = async () => {}, extra = {}) => {
    await p.emulateMedia({ colorScheme: scheme });
    await p.evaluate(async ([s, cols, more]) => {
      const store = await import(chrome.runtime.getURL('/lib/store.js'));
      const vault = await import(chrome.runtime.getURL('/lib/vault.js'));
      const widgets = {};
      const items = [];
      const data = {};
      cols.forEach((list, col) => list.forEach(([type, config, content, title]) => {
        const id = crypto.randomUUID();
        widgets[id] = { ...store.createWidget(type), id, title: title ?? '' };
        widgets[id].config = { ...widgets[id].config, ...config };
        items.push({ id, col, span: 1 });
        if (content) data[id] = content;
      }));
      await store.importBoard({ app: 'cubbydeck', version: 2, board: { settings: s, widgets, profiles: [
        { id: 'one', name: more.names[0], icon: 'home', layouts: { [cols.length]: items }, base: cols.length },
        { id: 'two', name: more.names[1], icon: 'briefcase', layouts: {} }] }, data, folderPaths: more.folderPaths });
      await chrome.storage.local.set({ backup: { since: Date.now() } }); // no reminder, as the clock is ahead
      if (more.photo) await chrome.storage.local.set({ backgroundImage: more.photo });
      if (more.feeds) await vault.writeCache('feeds', more.feeds);
      if (more.calendars) await vault.writeCache('calendars', more.calendars);
      await vault.writeCache('timers', { list: more.timers ?? [] });
      if (more.pomodoro) await chrome.storage.local.set({ pomodoro: { ...more.pomodoro, endsAt: Date.now() + more.pomodoro.left } });
      else await chrome.storage.local.remove('pomodoro');
    }, [{ columns: 'auto', background: 'color', gradient: true, ...settings }, columns, { ...extra, photo: extra.wallpaper && photo(extra.wallpaper), names: [L('Privat', 'Personal'), L('Arbeit', 'Work')] }]);
    if (extra.tabs) {
      opened = await Promise.all(['garten', 'rezepte', 'musik'].map(async (host) => {
        const page = await ctx.newPage();
        await page.goto(site(host));
        return page;
      }));
      await p.bringToFront();
    }
    const picture = async () => {
      await p.reload();
      await p.waitForSelector('.widget');
      await useFont(p);
      await p.mouse.move(640, 3);
      await p.waitForTimeout(900);
      await then();
      await p.waitForTimeout(300);
      return p.screenshot();
    };
    let result = await picture();
    if (extra.split) {
      await p.emulateMedia({ colorScheme: scheme === 'dark' ? 'light' : 'dark' });
      result = await halves(result, await picture());
    }
    writeFileSync(path.join(OUT, `${what}-${number}.png`), result);
    await Promise.all(opened.splice(0).map((page) => page.close()));
  };

  const folderPaths = await p.evaluate(async () => {
    const { listFolders } = await import(chrome.runtime.getURL('/lib/bookmarks.js'));
    return Object.fromEntries((await listFolders()).map((x) => [x.id, x.path]));
  });
  const clock = ['clock', { date: true, place }];
  const bar = ['bookmarks', { folderId: '1', view: 'tiles' }];
  const folder = (i, view = 'list') => ['bookmarks', { folderId: ids[i], view }];
  const shopping = L('## Heute\n- [x] Pflanzen gießen\n- [ ] Tickets buchen\n- [ ] Bei **Jonas** melden\n\n> Schlüssel liegt bei den Nachbarn.', '## Today\n- [x] Water the plants\n- [ ] Book the tickets\n- [ ] Call **Jonas** back\n\n> The neighbours have the key.');
  const hour = 3600000;
  const costs = L('| Was | Wer | Preis |\n|---|---|--:|\n| Hütte | Jonas | 180 € |\n| Zug | Mira | 96 € |\n| Essen | alle | 75 € |\n\n- [x] Hütte reservieren\n- [ ] Karten herunterladen\n- [ ] **Stirnlampe** einpacken',
    '| What | Who | Price |\n|---|---|--:|\n| Hut | Jonas | £160 |\n| Train | Mira | £84 |\n| Food | all | £65 |\n\n- [x] Book the hut\n- [ ] Download the maps\n- [ ] Pack the **head torch**');
  const note = (title, color, text = '-') => ({ id: title, title, text, color, code: false });
  const stack = { notes: [note(L('Einkauf', 'Shopping'), 'green'), note(L('Ideen für den Garten', 'Ideas for the garden'), 'blue'), note(L('Buchtipps', 'Books to read'), 'pink'), note(L('Wanderwochenende', 'Hiking weekend'), 'amber', costs)] };
  const today = { notes: [{ ...note('', 'amber', shopping) }] };
  const news = (name, list) => ({ at: NOW, title: name, items: list.map(([title, h], i) => ({ title, link: `${site(name.toLowerCase().replace(/\W/g, ''))}${i}`, date: NOW - h * hour })) });
  const feeds = {
    [`${site('pixelpost')}feed`]: news('Pixelpost', [[L('Container Queries im Alltag: fünf kleine Beispiele', 'Container queries in practice: five small examples'), 0.6], [L('Warum Formulare ohne JavaScript oft besser sind', 'Why forms are often better without JavaScript'), 7], [L('Ein Jahr mit OKLCH-Farben', 'A year with OKLCH colours'), 30], [L('Bilder verkleinern, ohne dass man es sieht', 'Smaller images without anyone noticing'), 52]]),
    [`${site('gartenblog')}feed`]: news(L('Gartenblog', 'Garden Notes'), [[L('Was im Frühbeet jetzt schon wächst', 'What already grows in the cold frame'), 2.5], [L('Kompost ansetzen, Schritt für Schritt', 'Starting a compost heap, step by step'), 26], [L('Tomaten vorziehen am Fenster', 'Raising tomatoes on the windowsill'), 49]]),
    [`${site('stadtradio')}feed`]: news(L('Stadtradio', 'City Radio'), [[L('Neue Radbrücke öffnet am Samstag', 'New cycle bridge opens on Saturday'), 1.2], [L('Lesenacht in der Bibliothek', 'Reading night at the library'), 5], [L('Flohmarkt zieht auf den Schlossplatz um', 'Flea market moves to the castle square'), 28]]),
  };
  const feedData = { feeds: Object.entries(feeds).map(([url, f]) => ({ url, name: f.title })), read: [] };
  const date = (n) => new Date(NOW + n * 24 * hour).toLocaleDateString('sv'); // 0 is today, a Wednesday
  /** list: [title, days from today, start or null for the whole day, end or number of days, place] */
  const events = (name, list) => ({ at: NOW, name, from: date(-62), to: date(400),
    details: list.map(([title, , , , place = '']) => ({ title, place })),
    events: list.map(([, n, start, end], i) => (start
      ? [i, new Date(`${date(n)}T${start}`).getTime(), new Date(`${date(n)}T${end}`).getTime()]
      : [i, date(n), date(n + end - 1)])) });
  const calendars = {
    [`${site('kalender')}privat.ics`]: events(L('Privat', 'Personal'), [
      [L('Chorprobe', 'Choir practice'), 0, '19:30', '21:00', L('Gemeindehaus', 'Village hall')],
      [L('Zahnarzt', 'Dentist'), 1, '15:15', '16:00'], [L('Chorprobe', 'Choir practice'), -7, '19:30', '21:00'], [L('Chorprobe', 'Choir practice'), 7, '19:30', '21:00'],
      [L('Wanderwochenende', 'Hiking weekend'), 10, null, 2], [L('Geburtstag Mira', "Mira's birthday"), -3, null, 1]]),
    [`${site('kalender')}feiertage.ics`]: events(L('Feiertage', 'Holidays'), de
      ? [['Christi Himmelfahrt', -6, null, 1], ['Pfingstmontag', 5, null, 1], ['Fronleichnam', 15, null, 1]]
      : [['Early May bank holiday', -9, null, 1], ['Spring bank holiday', 19, null, 1]]),
  };
  const calendarData = { calendars: Object.entries(calendars).map(([url, c], i) => ({ url, name: c.name, color: ['blue', 'orange'][i] })) };
  const tab = (host, title, group = null) => ({ url: site(host), title, group });
  const parked = { sessions: [
    { id: 'a', at: NOW - 2 * hour, name: L('Urlaub planen', 'Planning the holiday'), groups: [{ title: L('Anreise', 'Getting there'), color: 'blue' }, { title: L('Unterkunft', 'Places to stay'), color: 'green' }],
      tabs: [tab('fahrplan', L('Nachtzug nach Süden', 'Night train south'), 0), tab('karten', L('Karte der Region', 'Map of the region'), 0), tab('huetten', L('Hütten mit freien Betten', 'Huts with free beds'), 1), tab('fotos', L('Packliste', 'Packing list'))] },
    { id: 'b', at: NOW - 26 * hour, name: L('Küche renovieren', 'Kitchen renovation'), groups: [], tabs: [tab('design', L('Farben für kleine Räume', 'Colours for small rooms')), tab('projekte', L('Kostenplan', 'Budget'))] },
  ] };
  const day = new Date(NOW).toLocaleDateString('sv');
  const meds = { consent: 1, times: [{ id: 'morning', label: L('Morgens', 'Morning'), time: '08:00' }, { id: 'evening', label: L('Abends', 'Evening'), time: '18:00' }],
    meds: [
      { id: 'm1', name: L('Vitamin D', 'Vitamin D'), unit: 'tablet', rhythm: 'daily', doses: { morning: 1 }, start: day, since: day, track: true, stock: 9, pack: 60, warnDays: 14 },
      { id: 'm2', name: 'Magnesium', unit: 'tablet', rhythm: 'daily', doses: { evening: 2 }, start: day, since: day, track: true, stock: 80, pack: 100, warnDays: 14 },
      { id: 'm3', name: L('Eisen', 'Iron'), unit: 'tablet', rhythm: 'daily', doses: { morning: 0.5 }, start: day, since: day, track: false }],
    log: { [day]: { 'm1|morning': { dose: 1, used: 1 } } } };

  const week = (n) => new Date(NOW - (2 - n) * 24 * hour).toLocaleDateString('sv'); // 0 is Monday, today is Wednesday
  const habits = { habits: [
    { id: 'h1', name: L('Lesen', 'Reading'), rhythm: 'daily' },
    { id: 'h2', name: L('Spaziergang', 'Walk'), rhythm: 'daily' },
    { id: 'h3', name: L('Yoga', 'Yoga'), rhythm: 'weekdays', weekdays: [1, 3, 5] },
    { id: 'h4', name: L('Gitarre üben', 'Guitar practice'), rhythm: 'weekly', times: 3 }],
    log: { [week(0)]: ['h1', 'h2', 'h3', 'h4'], [week(1)]: ['h1', 'h4'], [week(2)]: ['h2'] } };
  const snippets = { snippets: [
    { id: 's1', title: L('Antwort: Termin bestätigen', 'Reply: confirm a date'), text: L('Vielen Dank, der Termin passt gut. Bis dann!', 'Thank you, that date works well. See you then!') },
    { id: 's2', title: L('Gruß', 'Sign-off'), text: L('Viele Grüße und einen schönen Tag', 'Kind regards and have a nice day') },
    { id: 's3', title: L('Kundennummer', 'Customer number'), text: '0000', hidden: true }] };

  await show(1, { surface: 'mica', accent: 'violet', background: 'image' }, [
    [clock, ['search', {}], ['notes', { markdown: true }, shopping]],
    [bar, ['feeds', { count: 4 }, feedData]],
    [folder(0), folder(1), folder(2)]], 'light', undefined, { folderPaths, feeds, wallpaper: 'reflection', split: true });
  await show(2, { surface: 'mica', accent: 'violet', background: 'image' }, [[['pomodoro', {}], clock], [bar], [folder(0), folder(1)]], 'dark', async () => {
    await p.getByRole('button', { name: L('Fokusmodus', 'Focus mode') }).click();
    await p.waitForTimeout(900);
    await p.mouse.move(640, 790);
    await p.evaluate(() => document.activeElement.blur());
  }, { folderPaths, wallpaper: 'reflection', pomodoro: { phase: 'focus', round: 2, left: 17.4 * 60000, sound: 'forest', muted: false } });
  await show(3, { surface: 'mica', accent: 'violet', backgroundColor: '#cdbfe6' }, [
    [clock, ['calendar', { days: 1 }, calendarData]],
    [['notes', {}, stack], ['snippets', {}, snippets]],
    [['parking', {}, { sessions: parked.sessions.slice(0, 1) }], ['feeds', { count: 4 }, feedData]]], 'light', async () => {
    await p.bringToFront();
    await p.waitForTimeout(500);
  }, { folderPaths, feeds, calendars, tabs: true, timers: [{ id: 't1', start: NOW - 2 * 60000, end: NOW + 8.4 * 60000, name: L('Nudeln', 'Pasta'), over: false }, { id: 't2', start: NOW - hour, end: NOW + 79 * 60000, name: L('Anruf', 'Phone call'), clock: true, over: false }] });
  await show(4, { surface: 'mica', background: 'image' }, [
    [['medication', {}, meds], ['search', {}]],
    [['pomodoro', {}], folder(0), folder(1)],
    [clock, ['notes', {}, today], folder(2)]], 'light', undefined, { folderPaths, wallpaper: 'hills', pomodoro: { phase: 'focus', round: 2, left: 17.4 * 60000, sound: 'sea', muted: true } });
  await show(5, { surface: 'paper', background: 'image' }, [
    [clock, ['snippets', {}, snippets], folder(0)],
    [bar, ['notes', { markdown: true }, shopping]],
    [['habits', {}, habits], folder(1)]], 'dark', undefined, { folderPaths, wallpaper: 'slope' });
}
await ctx.close();
web.closeAllConnections();
web.close();
