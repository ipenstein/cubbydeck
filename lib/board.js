import { WIDGETS } from '../widgets/index.js';
import { clamp, normalizeLayout } from './layout.js';
import { ACCENTS } from './accent.js';

/*
 * The shape of a board, without storing it:
 *   settings   apply to all profiles; those in APPEARANCE only where a profile has no "appearance" of its own
 *   widgets    all widgets by id. A widget can be part of several profiles, which then share its content
 *   profiles   [{ id, name, icon, layouts, base, appearance }], always at least one
 *
 * The number of columns depends on the window width. "layouts" keeps one arrangement per number of
 * columns the user has arranged, "base" is the latest of them. All others are derived from it.
 * They also tell which widgets belong to a profile.
 */
export const MAX_COLUMNS = 12;
export const COLUMN_WIDTH = { min: 200, max: 1000, default: 360 }; // px
const THEMES = ['system', 'light', 'dark'];
const TEXT_SIZES = ['small', 'medium', 'large']; // 14, 16 and 18 px, see base.css
const SURFACES = ['mica', 'paper'];
export const COVER = { min: 0, max: 100, default: 40 }; // %, how much mica hides the background; text is readable even at 0
export const APPEARANCE = ['theme', 'textSize', 'accent', 'surface', 'tint', 'cover', 'background', 'backgroundColor', 'gradient'];
export const REMINDERS = [14, 30, 90, 0]; // days without an export until a reminder, 0 is never
export const PROFILE_ICONS = ['layers', 'home', 'briefcase', 'code', 'book', 'heart', 'star', 'game'];
const DEFAULT_PROFILE = 'default'; // id, the same in all tabs that convert an old board
export const NAME_LENGTH = 40; // of a profile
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
    header: typeof raw.header === 'boolean' ? raw.header : def.header,
    collapsed: raw.collapsed === true,
    // Shown as a pill in the toolbar, and what a click on it opens again
    ...(def.pill && ['widget', 'focus'].includes(raw.minimized) && { minimized: raw.minimized }),
    config: normalizeConfig(def, raw.config),
  };
}

const isCount = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_COLUMNS;

/** fixed: "columns" may hold a number, not only 'auto'. */
function normalizeSettings(s, fixed = true) {
  // Up to version 1.23 there were surfaces with an adjustable opacity ("smooth", before that "solid" and "acrylic").
  const cover = s?.cover ?? { smooth: s?.opacity ?? 100, solid: 100, acrylic: s?.opacity ?? 60 }[s?.surface];
  return {
    columns: fixed && isCount(s?.columns) ? s.columns : 'auto',
    columnWidth: Number.isFinite(s?.columnWidth)
      ? clamp(Math.round(s.columnWidth), COLUMN_WIDTH.min, COLUMN_WIDTH.max) : COLUMN_WIDTH.default,
    theme: oneOf(THEMES, s?.theme, 'system'),
    textSize: oneOf(TEXT_SIZES, s?.textSize, 'medium'),
    accent: Object.hasOwn(ACCENTS, s?.accent ?? '') ? s.accent : 'auto',
    surface: oneOf(SURFACES, s?.surface, 'mica'),
    tint: Object.hasOwn(ACCENTS, s?.tint ?? '') ? s.tint : 'accent',
    cover: Number.isFinite(cover) ? clamp(Math.round(cover), COVER.min, COVER.max) : COVER.default,
    background: oneOf(BACKGROUNDS, s?.background, 'default'),
    backgroundColor: /^#[0-9a-f]{6}$/i.test(s?.backgroundColor) ? s.backgroundColor : '#2f4a46',
    gradient: s?.gradient === true,
    backupReminder: oneOf(REMINDERS, s?.backupReminder, 30),
  };
}
export const pickAppearance = (settings) => Object.fromEntries(APPEARANCE.map((key) => [key, settings[key]]));

/** Ids of the widgets of a profile. */
export const members = (profile) => new Set(Object.values(profile.layouts).flat().map((o) => o.id));

function normalizeProfile(raw, widgets, extra = []) {
  // Version 1.0 had a single arrangement in "columns" and always a fixed number of columns.
  const old = !raw.layouts && Array.isArray(raw.columns);
  const source = Object.entries(old ? { [clamp(raw.columns.length, 1, MAX_COLUMNS)]: raw.columns } : raw.layouts ?? {})
    .filter(([key, value]) => isCount(Number(key)) && Array.isArray(value));
  // Up to version 1.1 an arrangement was a list of ids per column.
  const named = source.flatMap(([, items]) => items.flat().map((o) => o?.id ?? o));
  const ids = [...new Set([...named, ...extra])].filter((id) => Object.hasOwn(widgets, id));
  const layouts = {};
  for (const [key, value] of source) layouts[Number(key)] = normalizeLayout(value, Number(key), ids);
  if (!Object.keys(layouts).length) layouts[3] = normalizeLayout([], 3, ids);
  return {
    id: raw.id,
    name: typeof raw.name === 'string' ? raw.name.trim().slice(0, NAME_LENGTH) : '',
    icon: oneOf(PROFILE_ICONS, raw.icon, PROFILE_ICONS[0]),
    layouts,
    base: layouts[raw.base] ? raw.base : Number(Object.keys(layouts)[0]),
    appearance: raw.appearance ? pickAppearance(normalizeSettings(raw.appearance)) : null,
  };
}

/**
 * Brings stored or imported data into a complete, consistent shape with a fixed key order.
 * Up to version 1.20 there were no profiles, "layouts" and "base" belonged to the board itself.
 */
export function normalize(raw) {
  const widgets = {};
  for (const w of Object.values(raw?.widgets ?? {})) {
    const widget = normalizeWidget(w);
    if (widget) widgets[widget.id] = widget;
  }
  const seen = new Set();
  let profiles = (Array.isArray(raw?.profiles) ? raw.profiles : [])
    .filter((p) => typeof p?.id === 'string' && /^[\w-]{1,64}$/.test(p.id) && !seen.has(p.id) && seen.add(p.id));
  if (!profiles.length) profiles = [{ id: DEFAULT_PROFILE, layouts: raw?.layouts, columns: raw?.columns, base: raw?.base }];
  profiles = profiles.map((p) => normalizeProfile(p, widgets));
  // A widget must not get lost because no arrangement mentions it.
  const placed = new Set(profiles.flatMap((p) => [...members(p)]));
  const lost = Object.keys(widgets).filter((id) => !placed.has(id));
  if (lost.length) profiles[0] = normalizeProfile(profiles[0], widgets, lost);
  // Up to version 1.5 the limited height was a setting of the widget.
  for (const item of profiles.flatMap((p) => Object.values(p.layouts).flat())) {
    if (raw.widgets[item.id]?.limited === true) item.height ??= 'window';
  }
  const old = !raw?.profiles && !raw?.layouts && Array.isArray(raw?.columns);
  return { settings: normalizeSettings(raw?.settings, !old), widgets, profiles };
}

/** What one profile shows: { settings, widgets, layouts, base }. */
export function project(board, profile) {
  const ids = members(profile);
  return {
    settings: { ...board.settings, ...profile.appearance },
    widgets: Object.fromEntries(Object.entries(board.widgets).filter(([id]) => ids.has(id))),
    layouts: profile.layouts,
    base: profile.base,
  };
}

/** Puts the changed view of a profile back into the board. Widgets left by their last profile are gone. */
export function merge(board, profile, { settings, widgets, layouts, base }) {
  if (profile.appearance) profile.appearance = pickAppearance(settings);
  board.settings = profile.appearance ? { ...settings, ...pickAppearance(board.settings) } : settings;
  const before = members(profile);
  const elsewhere = new Set(board.profiles.filter((p) => p !== profile).flatMap((p) => [...members(p)]));
  Object.assign(board.widgets, widgets);
  for (const id of before) if (!widgets[id] && !elsewhere.has(id)) delete board.widgets[id];
  const ids = Object.keys(widgets);
  profile.base = base;
  profile.layouts = Object.fromEntries(Object.entries(layouts).map(([count, items]) => [count, normalizeLayout(items, Number(count), ids)]));
}
