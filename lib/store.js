import { WIDGETS } from '../widgets/index.js';
import { clamp, derive, normalizeLayout } from './layout.js';
import { listFolders, getFolder } from './bookmarks.js';
import { LockedError, ME, dataKey, getData, hasData, onForeignChange, open, protect, putRecord, seal, setData, setDataLate, storeAllLate, takeRecord } from './vault.js';

export { getData, hasData, setData, setDataLate };

/*
 * chrome.storage.local layout
 *   board            settings, widgets, layouts
 *   data:<widgetId>  content of a widget, e.g. the text of a note, encrypted, see lib/vault.js
 *   backgroundImage  data URL
 *   weather          latest readings, see lib/weather.js
 *   feeds            entries of the feeds, see lib/feeds.js
 *   pomodoro         the running timer, see lib/pomodoro.js
 * Weather and feeds are encrypted as well, and so are the places in "board": their config holds a record of
 * lib/vault.js instead of the place.
 *
 * The number of columns depends on the window width. "layouts" keeps one arrangement per number of
 * columns the user has arranged, "base" is the latest of them. All others are derived from it.
 *
 * "by" marks which page wrote a value, so a page can ignore its own change events.
 */
const storage = chrome.storage.local;

export const COLORS = ['slate', 'red', 'orange', 'green', 'teal', 'blue', 'violet', 'pink'];
export const MAX_COLUMNS = 12;
export const COLUMN_WIDTH = { min: 200, max: 1000, default: 360 }; // px
const THEMES = ['system', 'light', 'dark'];
const LOOKS = ['quiet', 'muted', 'strong'];
const SURFACES = ['solid', 'acrylic', 'mica'];
export const OPACITY = { min: 40, max: 95, default: 60 }; // %
const BACKGROUNDS = ['default', 'color', 'image'];
const oneOf = (list, value, fallback) => (list.includes(value) ? value : fallback);

const normalizePlace = (p) => (typeof p?.name === 'string' && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180
  ? { name: p.name, lat: Number(p.lat), lon: Number(p.lon) } : null);

function normalizeConfig(def, raw) {
  const config = {};
  for (const f of def.fields) {
    const value = raw?.[f.key];
    if (f.type === 'checkbox') config[f.key] = typeof value === 'boolean' ? value : f.default;
    else if (f.type === 'select') config[f.key] = oneOf(f.options.map(([v]) => v), value, f.default);
    else if (f.type === 'number') config[f.key] = Number.isFinite(value) ? clamp(Math.round(value), f.min, f.max) : f.default;
    else if (f.type === 'place') config[f.key] = normalizePlace(value);
    else config[f.key] = typeof value === 'string' ? value : f.default;
  }
  return config;
}

export function createWidget(type, overrides = {}) {
  return normalizeWidget({ id: crypto.randomUUID(), type, ...overrides });
}

function normalizeWidget(raw) {
  const def = WIDGETS[raw?.type];
  if (!def || typeof raw.id !== 'string') return null;
  return {
    id: raw.id,
    type: raw.type,
    title: typeof raw.title === 'string' ? raw.title : '',
    color: oneOf(COLORS, raw.color, def.color),
    header: typeof raw.header === 'boolean' ? raw.header : def.header,
    collapsed: raw.collapsed === true,
    config: normalizeConfig(def, raw.config),
  };
}

const isCount = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_COLUMNS;

/** Brings stored or imported data into a complete, consistent shape with a fixed key order. */
export function normalize(raw) {
  const s = raw?.settings ?? {};
  const surface = oneOf(SURFACES, s.surface === 'fluent' ? 'mica' : s.surface, 'solid');
  const widgets = {};
  for (const w of Object.values(raw?.widgets ?? {})) {
    const widget = normalizeWidget(w);
    if (widget) widgets[widget.id] = widget;
  }

  // Version 1.0 had a single arrangement in "columns" and always a fixed number of columns.
  const old = !raw?.layouts && Array.isArray(raw?.columns);
  const source = old ? { [clamp(raw.columns.length, 1, MAX_COLUMNS)]: raw.columns } : raw?.layouts ?? {};
  const layouts = {};
  for (const [key, value] of Object.entries(source)) {
    const count = Number(key);
    if (isCount(count) && Array.isArray(value)) layouts[count] = normalizeLayout(value, count, Object.keys(widgets));
  }
  // Up to version 1.5 the limited height was a setting of the widget.
  for (const item of Object.values(layouts).flat()) {
    if (raw.widgets[item.id]?.limited === true) item.height ??= 'window';
  }
  if (!Object.keys(layouts).length) layouts[3] = normalizeLayout([], 3, Object.keys(widgets));

  return {
    settings: {
      columns: !old && isCount(s.columns) ? s.columns : 'auto',
      columnWidth: Number.isFinite(s.columnWidth)
        ? clamp(Math.round(s.columnWidth), COLUMN_WIDTH.min, COLUMN_WIDTH.max) : COLUMN_WIDTH.default,
      theme: oneOf(THEMES, s.theme, 'system'),
      look: oneOf(LOOKS, s.look, 'quiet'),
      surface,
      // Up to version 1.12 the outline was a fixed part of mica.
      outline: typeof s.outline === 'boolean' ? s.outline : surface === 'mica',
      shadow: s.shadow !== false,
      opacity: Number.isFinite(s.opacity) ? clamp(Math.round(s.opacity), OPACITY.min, OPACITY.max) : OPACITY.default,
      background: oneOf(BACKGROUNDS, s.background, 'default'),
      backgroundColor: /^#[0-9a-f]{6}$/i.test(s.backgroundColor) ? s.backgroundColor : '#2f4a46',
      gradient: s.gradient === true,
    },
    widgets,
    layouts,
    base: layouts[raw?.base] ? raw.base : Number(Object.keys(layouts)[0]),
  };
}

const fittingColumns = (width, gap, min) => clamp(Math.floor((width + gap) / (min + gap)), 1, MAX_COLUMNS);

/** Number of columns for a board of the given width. */
export function columnCount(width, gap) {
  const { columns, columnWidth } = getState().settings;
  const fitting = (min) => fittingColumns(width, gap, min);
  return columns === 'auto' ? fitting(columnWidth) : Math.min(columns, fitting(COLUMN_WIDTH.min));
}

/** Arrangement for a number of columns: the user's own, or one derived from the latest. */
export function getLayout(count) {
  const { layouts, base } = state;
  return layouts[count] ? structuredClone(layouts[count]) : derive(layouts[base], base, count);
}

/** Stores an arrangement the user made. For use inside update(). */
export function setLayout(draft, count, items) {
  draft.layouts[count] = items;
  draft.base = count;
}

/** Arrangement of a new board: clock, search and notes, then the welcome widget, then the bookmarks. */
function firstLayout(count, { clock, search, notes, welcome, bar, lists }) {
  const items = [];
  const heights = Array(count).fill(0); // estimated px, only used to spread the bookmarks
  const add = (widget, col, height, limited = false) => {
    items.push({ id: widget.id, col, span: 1, ...(limited && { height: 'window' }) });
    heights[col] += Math.min(height, 800);
  };
  add(clock, 0, 140);
  add(search, 0, 80);
  add(notes, 0, 170);
  add(welcome, Math.min(1, count - 1), 800, true);
  const addBookmarks = (widget, height, limited) => {
    const free = heights.slice(count > 2 ? 2 : 0);
    add(widget, count - free.length + free.indexOf(Math.min(...free)), height, limited);
  };
  if (bar) addBookmarks(bar.widget, 60 + Math.ceil(bar.size / 3) * 90, bar.size > 24);
  for (const { widget, size } of lists) addBookmarks(widget, 80 + size * 32, size > 15);
  return items;
}

async function firstBoard() {
  const folders = await listFolders();
  const barFolder = folders.find((f) => f.path[0] === 'bookmarks-bar') ?? folders[0];
  const inBar = (await getFolder(barFolder?.id))?.children ?? [];
  const bookmarks = (folderId, view, color) => createWidget('bookmarks', { color, config: { folderId, view } });
  const parts = {
    clock: createWidget('clock'),
    search: createWidget('search'),
    welcome: createWidget('welcome'),
    notes: createWidget('notes'),
    bar: barFolder && { widget: bookmarks(barFolder.id, 'tiles', 'blue'), size: inBar.length },
    lists: inBar.filter((n) => n.children?.length).slice(0, 3)
      .map((n, i) => ({ widget: bookmarks(n.id, 'list', ['teal', 'orange', 'violet'][i]), size: n.children.length })),
  };
  const widgets = [parts.clock, parts.search, parts.welcome, parts.notes, parts.bar?.widget, ...parts.lists.map((l) => l.widget)].filter(Boolean);
  const count = fittingColumns(screen.availWidth - 60, 18, COLUMN_WIDTH.default);
  return normalize({
    widgets: Object.fromEntries(widgets.map((w) => [w.id, w])),
    layouts: { [count]: firstLayout(count, parts) },
  });
}

let state;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

/* Settings shown while the user tries them out in the dialog, they are not stored. "image" is a new background. */
let trial = null;
export function tryOut(settings) {
  if (!trial && !settings) return;
  trial = settings;
  emit();
}
export const isTrial = () => trial !== null;

export const getState = () => (trial ? { ...state, settings: { ...state.settings, ...trial } } : state);
export const onStateChanged = (fn) => listeners.add(fn);

export async function load() {
  const { board } = await storage.get('board');
  if (board) {
    state = await openBoard(board);
    // Up to version 1.18 places were stored in plain text.
    const plain = Object.values(board.widgets ?? {}).some((w) => placeFields(w).some((f) => !w.config[f.key].box));
    if (plain) await saveBoard(state);
  } else {
    state = await firstBoard();
    await saveBoard(state);
  }
  await protect();
  return state;
}

const placeId = (widget) => `place:${widget.id}`;
const placeFields = (widget) => (WIDGETS[widget?.type]?.fields ?? []).filter((f) => f.type === 'place' && widget.config?.[f.key]);

/** The board as it is stored, with encrypted places. */
async function sealBoard(board) {
  const sealed = structuredClone(board);
  for (const widget of Object.values(sealed.widgets)) {
    for (const f of placeFields(widget)) widget.config[f.key] = await seal(placeId(widget), widget.config[f.key]);
  }
  return { ...sealed, by: ME };
}

/** Reverses sealBoard(). A place that can't be read is dropped, it is quickly chosen again. */
async function openBoard(stored) {
  const board = structuredClone(stored);
  for (const widget of Object.values(board.widgets ?? {})) {
    for (const f of placeFields(widget)) {
      const value = widget.config[f.key];
      if (!value.box) continue;
      widget.config[f.key] = await open(placeId(widget), value).catch((error) => {
        if (error instanceof LockedError) return null;
        throw error;
      });
    }
  }
  return normalize(board);
}

/** Runs one after the other, as encrypting must not change the order in which boards are stored. */
let queue = Promise.resolve();
let writing = 0;
function saveBoard(board) {
  writing += 1;
  const saved = queue.then(async () => storage.set({ board: await sealBoard(board) })).finally(() => { writing -= 1; });
  queue = saved.catch(() => {});
  return saved;
}

/** Applies a change to the board. The board stays as it was if saving fails. */
export async function update(change) {
  const draft = structuredClone(state);
  change(draft);
  const next = normalize(draft);
  const previous = state;
  state = next;
  try {
    await saveBoard(next);
  } catch (error) {
    if (state === next) state = previous;
    throw error;
  } finally {
    emit();
  }
}

const dataListeners = new Map();
export function onDataChanged(id, fn) {
  dataListeners.set(id, fn);
  return () => { if (dataListeners.get(id) === fn) dataListeners.delete(id); };
}

/** Removes a widget and returns a function that brings it back, including its content. */
export async function removeWidget(id) {
  const widget = state.widgets[id];
  const positions = Object.entries(state.layouts).map(([count, items]) => {
    const index = items.findIndex((o) => o.id === id);
    return [count, index, items[index]];
  });
  await update((s) => { delete s.widgets[id]; });
  const record = await takeRecord(id);
  return async () => {
    if (record) await putRecord(id, record);
    await update((s) => {
      s.widgets[id] = widget;
      for (const [count, index, item] of positions) s.layouts[count]?.splice(index, 0, item);
    });
  };
}

export const getBackgroundImage = async () => trial?.image ?? (await storage.get('backgroundImage')).backgroundImage;
export const setBackgroundImage = (value) => storage.set({ backgroundImage: value });

const folderFields = (widget) => WIDGETS[widget.type].fields.filter((f) => f.type === 'folder');

export async function exportBoard() {
  await storeAllLate();
  const all = await storage.get(null);
  const board = structuredClone(state);
  // Folder ids differ between profiles, so the backup also carries the folder's path.
  const folders = new Map((await listFolders()).map((f) => [f.id, f.path]));
  const folderPaths = {};
  for (const widget of Object.values(board.widgets)) {
    for (const f of folderFields(widget)) {
      const path = folders.get(widget.config[f.key]);
      if (path) folderPaths[widget.config[f.key]] = path;
    }
  }
  const data = {};
  for (const id of Object.keys(board.widgets)) {
    if (all[dataKey(id)]) data[id] = await open(id, all[dataKey(id)]);
  }
  return { app: 'cubbydeck', version: 1, board, data, folderPaths, backgroundImage: all.backgroundImage };
}

const APP_NAMES = ['cubbydeck', 'cubbytab', 'bentotab', 'startboard']; // all but the first are earlier names of the extension

/** Returns the parsed backup, or null if the text isn't one. */
export function parseBackup(text) {
  try {
    const backup = JSON.parse(text);
    const valid = APP_NAMES.includes(backup?.app) && backup.version === 1 && backup.board?.widgets
      && (backup.board.layouts || backup.board.columns);
    return valid ? backup : null;
  } catch {
    return null;
  }
}

export async function importBoard(backup) {
  const next = normalize(backup.board);
  const folders = await listFolders();
  const samePath = (a, b) => a.length === b.length && a.every((part, i) => part === b[i]);
  for (const widget of Object.values(next.widgets)) {
    for (const f of folderFields(widget)) {
      const id = widget.config[f.key];
      const path = backup.folderPaths?.[id];
      const matches = Array.isArray(path) ? folders.filter((x) => samePath(x.path, path)) : [];
      widget.config[f.key] = (matches.find((x) => x.id === id) ?? matches[0])?.id ?? '';
    }
  }
  const values = { board: await sealBoard(next) };
  for (const id of Object.keys(next.widgets)) {
    const value = backup.data?.[id];
    if (value !== undefined) values[dataKey(id)] = await seal(id, value, 'import');
  }
  const image = backup.backgroundImage;
  if (typeof image === 'string' && image.startsWith('data:image/')) values.backgroundImage = image;

  const oldKeys = Object.keys(await storage.get(null));
  // Write first, clean up afterwards: a failed write must not cost the old board.
  await storage.set(values);
  await storage.remove(oldKeys.filter((k) => (k.startsWith('data:') || k === 'backgroundImage') && !(k in values)));
  state = next;
  emit();
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  const board = changes.board?.newValue;
  if (changes.backgroundImage) emit();
  if (!board || board.by === ME || !state) return;
  queue = queue.then(async () => {
    const latest = (await storage.get('board')).board;
    if (!latest || latest.by === ME) return;
    const next = await openBoard(latest);
    if (writing) return; // a change made here meanwhile is stored last and wins
    state = next;
    emit();
  }).catch((error) => console.error(error));
});
onForeignChange((id) => dataListeners.has(id), (id, value) => dataListeners.get(id)?.(value));
