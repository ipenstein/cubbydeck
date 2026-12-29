import { draggable } from './drag.js';
import { guard } from './ui.js';
import { moveEntry } from './bookmark-edit.js';

let dragged = null; // { node, ids } entry being dragged with the ids of all folders in it, across widgets
let marked = null; // element that shows where it would land
const MARKS = ['drop-before', 'drop-after', 'drop-into'];

function mark(el, name) {
  if (marked !== el) marked?.classList.remove(...MARKS);
  marked = el;
  for (const m of MARKS) el?.classList.toggle(m, m === name);
}

const idsIn = (node) => [node.id, ...(node.children ?? []).flatMap(idsIn)];

const zones = new WeakMap(); // body of a widget -> function that returns the folder it shows, with its children

/** Lets entries be dropped into a widget. */
export const acceptDrops = (body, getFolder) => zones.set(body, getFolder);

export function makeDraggable(li, node) {
  draggable(li, () => {
    let found = null;
    dragged = { node, ids: new Set(idsIn(node)) };
    return {
      parent: document.body,
      list: li.parentElement,
      inside: true,
      move(x, y, target) {
        const body = target?.closest('.widget-body');
        const folder = zones.get(body)?.();
        found = folder ? findTarget(target, x, y, body, folder) : null;
        mark(found?.el ?? null, found?.name);
      },
      end(dropped) {
        mark(null);
        dragged = null;
        if (dropped && found) guard(() => moveEntry(node, found.parentId, found.index));
      },
    };
  });
}

/** Entry closest to the pointer, which may be in a gap or behind the last one. */
function nearest(items, x, y) {
  let best;
  for (const el of items) {
    const box = el.getBoundingClientRect();
    const distance = Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
    if (!best || distance < best.distance) best = { el, box, distance };
  }
  return best;
}

/** Where a drop would put the entry: { el, name, parentId, index }, null if it can't or wouldn't move. */
function findTarget(target, x, y, body, folder) {
  const into = (el, parentId, index) =>
    (dragged.ids.has(parentId) ? null : { el, name: 'drop-into', parentId, index });
  const crumb = target.closest('.crumb');
  if (crumb) return into(crumb, folder.parentId);
  if (dragged.ids.has(folder.id) || folder.unmodifiable) return null;

  const items = [...body.querySelectorAll('.bookmarks > li')];
  if (!items.length) return into(body.querySelector('.empty'), folder.id);
  const { el, box, distance } = nearest(items, x, y);
  const at = items.indexOf(el);
  const node = folder.children[at];
  const inList = el.parentElement.classList.contains('view-list');
  const share = inList ? (y - box.top) / box.height : (x - box.left) / box.width;
  if (!node.url && !node.unmodifiable && distance === 0 && share > 0.25 && share < 0.75) return into(el, node.id);

  const after = share > 0.5;
  const index = at + (after ? 1 : 0);
  const own = folder.children.findIndex((child) => child.id === dragged.node.id);
  if (own >= 0 && (index === own || index === own + 1)) return null;
  return { el, name: after ? 'drop-after' : 'drop-before', parentId: folder.id, index };
}
