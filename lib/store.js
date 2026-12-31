import { WIDGETS } from '../widgets/index.js';
import { clamp, derive } from './layout.js';
import { COLUMN_WIDTH, MAX_COLUMNS, createWidget, members, merge, normalize, pickAppearance, project } from './board.js';
import { listFolders, getFolder } from './bookmarks.js';
import { LockedError, ME, dataKey, getData, hasData, onForeignChange, open, protect, putRecord, seal, setData, setDataLate, storeAllLate, takeRecord } from './vault.js';

export { COLUMN_WIDTH, COVER, MAX_COLUMNS, NAME_LENGTH, PROFILE_ICONS, REMINDERS, createWidget } from './board.js';
export { getData, hasData, setData, setDataLate };

/*
 * chrome.storage.local layout
 *   board            settings, widgets, profiles, see lib/board.js
 *   boardBefore      the board as it was before version 1.21 added profiles
 *   activeProfileId  profile chosen last, new tabs open with it. Open tabs keep theirs
 *   data:<widgetId>  content of a widget, e.g. the text of a note, encrypted, see lib/vault.js
 *   backgroundImage  data URL, "backgroundImage:<profileId>" for a profile with its own appearance
 *   weather          latest readings, see lib/weather.js
 *   feeds            entries of the feeds, see lib/feeds.js
 *   calendars        events of the calendars, see lib/calendars.js
 *   reminded         which events of calendars had a reminder, see lib/reminders.js
 *   timers           timers of the clock widget, see lib/timers.js
 *   pomodoro         the running timer, see lib/pomodoro.js
 *   backup           time of the last export, see lib/backup.js
 * Weather, feeds and calendars are encrypted as well, and so are the places in "board": their config holds a record of
 * lib/vault.js instead of the place.
 *
 * "by" marks which page wrote a value, so a page can ignore its own change events.
 */
const storage = chrome.storage.local;

const fittingColumns = (width, gap, min) => clamp(Math.floor((width + gap) / (min + gap)), 1, MAX_COLUMNS);

/** Number of columns for a board of the given width. */
export function columnCount(width, gap) {
  const { columns, columnWidth } = getState().settings;
  const fitting = (min) => fittingColumns(width, gap, min);
  return columns === 'auto' ? fitting(columnWidth) : Math.min(columns, fitting(COLUMN_WIDTH.min));
}

/** Arrangement for a number of columns: the user's own, or one derived from the latest. */
export function getLayout(count) {
  const { layouts, base } = profile();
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
  add(welcome, Math.min(1, count - 1), 400);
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
  const bookmarks = (folderId, view) => createWidget('bookmarks', { config: { folderId, view } });
  const parts = {
    clock: createWidget('clock'),
    search: createWidget('search'),
    welcome: createWidget('welcome'),
    notes: createWidget('notes'),
    bar: barFolder && { widget: bookmarks(barFolder.id, 'tiles'), size: inBar.length },
    lists: inBar.filter((n) => n.children?.length).slice(0, 3)
      .map((n) => ({ widget: bookmarks(n.id, 'list'), size: n.children.length })),
  };
  const widgets = [parts.clock, parts.search, parts.welcome, parts.notes, parts.bar?.widget, ...parts.lists.map((l) => l.widget)].filter(Boolean);
  const count = fittingColumns(screen.availWidth - 60, 18, COLUMN_WIDTH.default);
  return normalize({
    widgets: Object.fromEntries(widgets.map((w) => [w.id, w])),
    layouts: { [count]: firstLayout(count, parts) },
  });
}

let state; // the whole board
let current; // id of the profile this page shows
let latest; // id of the profile chosen last, maybe in another tab
const profile = (id = current) => state.profiles.find((p) => p.id === id);
const knownProfile = (...ids) => ids.find((id) => profile(id)) ?? state.profiles[0].id;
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

/** What the current profile shows: { settings, widgets, layouts, base }. */
export function getState() {
  const view = project(state, profile());
  return trial ? { ...view, settings: { ...view.settings, ...trial } } : view;
}
export const isLoaded = () => state !== undefined && current !== undefined;
export const onStateChanged = (fn) => listeners.add(fn);

/** preferred: profile to show instead of the one chosen last. */
export async function load(preferred) {
  const { board, activeProfileId } = await storage.get(['board', 'activeProfileId']);
  if (board) {
    state = await openBoard(board);
    const old = !board.profiles;
    if (old) await storage.set({ boardBefore: board });
    // Up to version 1.18 places were stored in plain text.
    const plain = Object.values(board.widgets ?? {}).some((w) => placeFields(w).some((f) => !w.config[f.key].box));
    if (plain || old) await saveBoard(state);
  } else {
    state = await firstBoard();
    await saveBoard(state);
  }
  latest = knownProfile(activeProfileId);
  current = knownProfile(preferred, latest);
  await protect();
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

/** Applies a change to the whole board. The board stays as it was if saving fails. */
async function commit(change) {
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

/** Applies a change to what a profile shows, see getState(). */
export const update = (change, id = current) => commit((board) => {
  const target = board.profiles.find((p) => p.id === id) ?? board.profiles.find((p) => p.id === current);
  const view = structuredClone(project(board, target));
  change(view);
  merge(board, target, view);
});

/** Restored bookmark folders have new ids. Points the widgets of all profiles to them. ids: Map(old -> new) */
export async function replaceFolders(ids) {
  const affected = (widget) => folderFields(widget).filter((f) => ids.has(widget.config[f.key]));
  if (!Object.values(state.widgets).some((w) => affected(w).length)) return;
  await commit((board) => {
    for (const widget of Object.values(board.widgets)) {
      for (const f of affected(widget)) widget.config[f.key] = ids.get(widget.config[f.key]);
    }
  });
}

const dataListeners = new Map();
export function onDataChanged(id, fn) {
  dataListeners.set(id, fn);
  return () => { if (dataListeners.get(id) === fn) dataListeners.delete(id); };
}

/** Names of the other profiles a widget belongs to. */
export const alsoIn = (id) => state.profiles.filter((p) => p.id !== current && members(p).has(id)).map(profileName);

/** Widgets of these types in all profiles, each with one profile that has it, the current one if possible. */
export function everyWidget(types) {
  const profiles = [profile(), ...state.profiles.filter((p) => p.id !== current)];
  return Object.values(state.widgets).filter((w) => types.includes(w.type)).flatMap((widget) => {
    const owner = profiles.find((p) => members(p).has(widget.id));
    return owner ? [{ widget, profile: { id: owner.id, name: profileName(owner), current: owner.id === current } }] : [];
  });
}

/** Widgets of a type that only other profiles have: [{ widget, profiles: names }]. */
export function elsewhere(type) {
  const here = members(profile());
  return Object.values(state.widgets).filter((w) => w.type === type && !here.has(w.id))
    .map((widget) => ({ widget, profiles: alsoIn(widget.id) }));
}

/**
 * Removes a widget from this profile and returns a function that brings it back. Its content is only deleted
 * if no other profile has the widget.
 */
export async function removeWidget(id) {
  const from = current;
  const widget = state.widgets[id];
  const shared = alsoIn(id).length > 0;
  const positions = Object.entries(profile().layouts).map(([count, items]) => {
    const index = items.findIndex((o) => o.id === id);
    return [count, index, items[index]];
  });
  await update((s) => { delete s.widgets[id]; });
  const record = shared ? null : await takeRecord(id);
  return async () => {
    if (record) await putRecord(id, record);
    await update((s) => {
      s.widgets[id] = state.widgets[id] ?? widget;
      for (const [count, index, item] of positions) s.layouts[count]?.splice(index, 0, item);
    }, from);
  };
}

/* ---------- Profiles ---------- */

const IMAGE = 'backgroundImage';
const imageKey = (id) => `${IMAGE}:${id}`;

export const profileName = (p) => p.name || chrome.i18n.getMessage('profileDefault');
/** All profiles: [{ id, name, icon, current }]. */
export const getProfiles = () => state.profiles.map((p) => ({ id: p.id, name: profileName(p), icon: p.icon, current: p.id === current }));
/** Whether the current profile has its own appearance. */
export const hasOwnLook = () => profile().appearance !== null;
/** The settings that apply to all profiles without their own appearance. */
export const sharedSettings = () => state.settings;
/** False if another tab has chosen a different profile since. */
export const isLatest = () => current === latest;

export async function switchTo(id) {
  if (!profile(id)) return;
  current = latest = id;
  emit();
  await storage.set({ activeProfileId: id });
}

export const changeProfile = (id, { name, icon }) => commit((board) => {
  Object.assign(board.profiles.find((p) => p.id === id) ?? {}, { name, icon });
});

/**
 * Adds a profile and returns its id. copy: with the widgets of the current one. Shareable widgets are the same
 * in both then, all others are copied with their content.
 */
export async function addProfile({ name, icon, copy }) {
  const id = crypto.randomUUID();
  const source = profile();
  const next = { id, name, icon };
  const copies = {};
  const written = [];
  try {
    if (copy) {
      await storeAllLate();
      const newId = new Map();
      for (const old of members(source)) {
        const widget = state.widgets[old];
        if (WIDGETS[widget.type].shareable) continue;
        const copied = { ...structuredClone(widget), id: crypto.randomUUID() };
        newId.set(old, copied.id);
        copies[copied.id] = copied;
        const value = await getData(old);
        if (value === undefined) continue;
        written.push(dataKey(copied.id));
        await setData(copied.id, value);
      }
      next.base = source.base;
      next.appearance = source.appearance;
      next.layouts = Object.fromEntries(Object.entries(source.layouts)
        .map(([count, items]) => [count, items.map((o) => ({ ...o, id: newId.get(o.id) ?? o.id }))]));
      const image = (await storage.get(imageKey(source.id)))[imageKey(source.id)];
      if (image) {
        written.push(imageKey(id));
        await storage.set({ [imageKey(id)]: image });
      }
    }
    await commit((board) => {
      Object.assign(board.widgets, copies);
      board.profiles.push(next);
    });
  } catch (error) {
    await storage.remove(written);
    throw error;
  }
  return id;
}

/** Deletes a profile with the widgets only it has. Returns a function that brings it back. */
export async function removeProfile(id) {
  const index = state.profiles.findIndex((p) => p.id === id);
  if (index < 0 || state.profiles.length < 2) return null;
  const removed = state.profiles[index];
  const others = state.profiles.filter((p) => p !== removed);
  const kept = new Set(others.flatMap((p) => [...members(p)]));
  const widgets = Object.values(state.widgets).filter((w) => members(removed).has(w.id) && !kept.has(w.id));
  const wasCurrent = id === current;
  if (wasCurrent) current = others[Math.min(index, others.length - 1)].id;
  try {
    await commit((board) => {
      board.profiles.splice(index, 1);
      for (const w of widgets) delete board.widgets[w.id];
    });
  } catch (error) {
    if (wasCurrent) current = id;
    emit();
    throw error;
  }
  if (latest === id) {
    latest = current;
    await storage.set({ activeProfileId: current });
  }
  const records = [];
  for (const w of widgets) records.push([w.id, await takeRecord(w.id)]);
  const image = await storage.get(imageKey(id));
  await storage.remove(imageKey(id));
  return async () => {
    for (const [widgetId, record] of records) if (record) await putRecord(widgetId, record);
    await storage.set(image);
    await commit((board) => {
      for (const w of widgets) board.widgets[w.id] = w;
      board.profiles.splice(index, 0, removed);
    });
    if (wasCurrent) await switchTo(id);
  };
}

/* ---------- Appearance ---------- */

export async function getBackgroundImage() {
  if (trial?.image) return trial.image;
  const own = trial ? trial.own : hasOwnLook();
  const key = imageKey(current);
  const images = await storage.get([IMAGE, key]);
  return (own && images[key]) || images[IMAGE];
}

/** Stores the settings. own: the appearance only applies to the current profile. image: a new background or null. */
export async function saveSettings(values, { own, image }) {
  const id = current;
  const key = imageKey(id);
  if (own && !image && values.background === 'image') {
    // From now on the profile keeps this image, whatever the others get.
    const images = await storage.get([IMAGE, key]);
    if (!images[key] && images[IMAGE]) await storage.set({ [key]: images[IMAGE] });
  }
  if (image) await storage.set({ [own ? key : IMAGE]: image });
  await commit((board) => {
    const target = board.profiles.find((p) => p.id === id);
    if (target) target.appearance = own ? pickAppearance(values) : null;
    board.settings = { ...board.settings, ...values, ...(own && pickAppearance(board.settings)) };
  });
  if (!own) await storage.remove(key);
}

/* ---------- Backup ---------- */

const folderFields = (widget) => WIDGETS[widget.type].fields.filter((f) => f.type === 'folder');

/** Whether any profile has content the user entered, which would be lost with the browser profile. */
export async function hasOwnContent() {
  const widgets = Object.values(state.widgets).filter((w) => w.type === 'notes' || WIDGETS[w.type].shareable);
  return (await Promise.all(widgets.map((w) => hasData(w.id)))).some(Boolean);
}

/** Turns the reminder of a backup on or off, for all profiles. */
export const setReminder = (days) => commit((board) => { board.settings.backupReminder = days; });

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
  const profileImages = {};
  for (const { id } of board.profiles) if (all[imageKey(id)]) profileImages[id] = all[imageKey(id)];
  return {
    app: 'cubbydeck', version: 2, activeProfileId: current, board, data, folderPaths, backgroundImage: all[IMAGE], profileImages,
  };
}

const APP_NAMES = ['cubbydeck', 'cubbytab', 'bentotab', 'startboard']; // all but the first are earlier names of the extension

/** Returns the parsed backup, or null if the text isn't one. Version 1 is from before there were profiles. */
export function parseBackup(text) {
  try {
    const backup = JSON.parse(text);
    const board = APP_NAMES.includes(backup?.app) && backup.board?.widgets ? backup.board : null;
    const valid = (backup?.version === 1 && (board?.layouts || board?.columns))
      || (backup?.version === 2 && Array.isArray(board?.profiles) && board.profiles.length);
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
  const active = next.profiles.find((p) => p.id === backup.activeProfileId) ?? next.profiles[0];
  const values = { board: await sealBoard(next), activeProfileId: active.id };
  for (const id of Object.keys(next.widgets)) {
    const value = backup.data?.[id];
    if (value !== undefined) values[dataKey(id)] = await seal(id, value, 'import');
  }
  const images = [[IMAGE, backup.backgroundImage], ...next.profiles.map(({ id }) => [imageKey(id), backup.profileImages?.[id]])];
  for (const [key, image] of images) {
    if (typeof image === 'string' && image.startsWith('data:image/')) values[key] = image;
  }

  const oldKeys = Object.keys(await storage.get(null));
  // Write first, clean up afterwards: a failed write must not cost the old board.
  await storage.set(values);
  await storage.remove(oldKeys.filter((k) => (k.startsWith('data:') || k.startsWith(IMAGE) || k === 'boardBefore') && !(k in values)));
  state = next;
  current = latest = active.id;
  emit();
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  const board = changes.board?.newValue;
  if (changes.activeProfileId?.newValue) latest = changes.activeProfileId.newValue;
  if (state && Object.keys(changes).some((key) => key.startsWith(IMAGE))) emit();
  if (!board || board.by === ME || !state) return;
  queue = queue.then(async () => {
    const stored = (await storage.get('board')).board;
    if (!stored || stored.by === ME) return;
    const next = await openBoard(stored);
    if (writing) return; // a change made here meanwhile is stored last and wins
    state = next;
    current = knownProfile(current, latest);
    emit();
  }).catch((error) => console.error(error));
});
onForeignChange((id) => dataListeners.has(id), (id, value) => dataListeners.get(id)?.(value));
