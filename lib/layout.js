/*
 * An arrangement is a list of { id, col, span }. Widgets are placed in list order, each as high up
 * as the widgets before it allow in all columns it covers. All functions return new lists.
 *
 * "height" is optional: a share (0 to 1) of the highest a widget can get in the window, so that it suits
 * every screen, or 'window' for "as high as the content, but not beyond the window".
 */
export const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

const overlap = (a, b) => a.col < b.col + b.span && b.col < a.col + a.span;

/** Pixel position of every widget: { tops: Map id -> top, bottoms: lower edge per column }. */
export function pack(items, count, heightOf, gap) {
  const next = Array(count).fill(0);
  const tops = new Map();
  for (const { id, col, span } of items) {
    const top = Math.max(...next.slice(col, col + span));
    tops.set(id, top);
    next.fill(top + heightOf(id) + gap, col, col + span);
  }
  return { tops, bottoms: next.map((y) => Math.max(0, y - gap)) };
}

/**
 * Puts an item at height y: below the widgets whose middle is above y, on top of all others.
 * Measured without the item itself, so the result doesn't flip while it is being dragged.
 */
export function insertAt(items, item, y, count, heightOf, gap) {
  const others = items.filter((o) => o.id !== item.id);
  const { tops } = pack(others, count, heightOf, gap);
  const middle = (o) => tops.get(o.id) + heightOf(o.id) / 2;
  others.sort((a, b) => middle(a) - middle(b));
  const index = others.findIndex((o) => overlap(o, item) && middle(o) > y);
  others.splice(index < 0 ? others.length : index, 0, item);
  return others;
}

/** Swaps an item with its neighbour above (step -1) or below (step 1). */
export function moveVertically(items, id, step) {
  const from = items.findIndex((o) => o.id === id);
  const result = [...items];
  for (let i = from + step; items[i]; i += step) {
    if (!overlap(items[i], items[from])) continue;
    result.splice(from, 1);
    result.splice(i, 0, items[from]);
    break;
  }
  return result;
}

const load = (items, count) =>
  Array.from({ length: count }, (_, col) => items.filter((o) => overlap(o, { col, span: 1 })).length);

export function emptiestColumn(items, count) {
  const loads = load(items, count);
  return loads.indexOf(Math.min(...loads));
}

/** Adapts an arrangement to another number of columns with as few moves as possible. */
export function derive(items, from, to) {
  let result = structuredClone(items);
  for (let count = from - 1; count >= to; count--) {
    const homeless = result.filter((o) => o.col === count);
    result = result.filter((o) => o.col < count);
    for (const o of result) o.span = Math.min(o.span, count - o.col);
    for (const o of homeless) result.push({ ...o, col: emptiestColumn(result, count), span: 1 });
  }
  for (let count = from; count < to; count++) {
    const loads = load(result, count);
    const fullest = loads.indexOf(Math.max(...loads));
    const last = result.findLast((o) => o.col === fullest && o.span === 1);
    if (last && loads[fullest] > 1) last.col = count;
  }
  return result;
}

const isHeight = (h) => h === 'window' || (Number.isFinite(h) && h > 0 && h <= 1);

/** Turns stored data into a valid arrangement that holds every widget exactly once. */
export function normalizeLayout(raw, count, widgetIds) {
  let entries = raw;
  if (raw.some(Array.isArray)) {
    // Up to version 1.1: one list of ids per column. Read row by row.
    const rows = Math.max(...raw.map((ids) => ids?.length ?? 0));
    entries = Array.from({ length: rows }, (_, row) => raw.map((ids, col) => ({ id: ids?.[row], col }))).flat();
  }
  const missing = new Set(widgetIds);
  const items = [];
  for (const entry of entries) {
    if (!missing.delete(entry?.id)) continue;
    const col = Number.isInteger(entry.col) ? clamp(entry.col, 0, count - 1) : 0;
    const span = Number.isInteger(entry.span) ? clamp(entry.span, 1, count - col) : 1;
    items.push({ id: entry.id, col, span, ...(isHeight(entry.height) && { height: entry.height }) });
  }
  missing.forEach((id) => items.push({ id, col: emptiestColumn(items, count), span: 1 }));
  return items;
}
