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

export function makeDraggable(li, node) {
  li.draggable = true;
  li.addEventListener('dragstart', (event) => {
    dragged = { node, ids: new Set(idsIn(node)) };
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-cubbydeck-bookmark', node.id);
    setTimeout(() => li.classList.add('dragging'));
  });
  li.addEventListener('dragend', () => {
    li.classList.remove('dragging');
    dragged = null;
    mark(null);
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
function findTarget(event, body, folder) {
  const into = (el, parentId, index) =>
    (dragged.ids.has(parentId) ? null : { el, name: 'drop-into', parentId, index });
  const crumb = event.target.closest?.('.crumb');
  if (crumb) return into(crumb, folder.parentId);
  if (dragged.ids.has(folder.id) || folder.unmodifiable) return null;

  const items = [...body.querySelectorAll('.bookmarks > li')];
  if (!items.length) return into(body.querySelector('.empty'), folder.id);
  const { el, box, distance } = nearest(items, event.clientX, event.clientY);
  const at = items.indexOf(el);
  const node = folder.children[at];
  const inList = el.parentElement.classList.contains('view-list');
  const share = inList ? (event.clientY - box.top) / box.height : (event.clientX - box.left) / box.width;
  if (!node.url && !node.unmodifiable && distance === 0 && share > 0.25 && share < 0.75) return into(el, node.id);

  const after = share > 0.5;
  const index = at + (after ? 1 : 0);
  const own = folder.children.findIndex((child) => child.id === dragged.node.id);
  if (own >= 0 && (index === own || index === own + 1)) return null;
  return { el, name: after ? 'drop-after' : 'drop-before', parentId: folder.id, index };
}

/** Lets entries be dropped into a widget. getFolder returns the folder it shows, with its children. */
export function acceptDrops(body, getFolder) {
  const target = (event) => (dragged && getFolder() ? findTarget(event, body, getFolder()) : null);
  body.addEventListener('dragover', (event) => {
    if (!dragged) return;
    const found = target(event);
    mark(found?.el ?? null, found?.name);
    if (!found) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  });
  body.addEventListener('dragleave', (event) => {
    if (dragged && !body.contains(event.relatedTarget)) mark(null);
  });
  body.addEventListener('drop', (event) => {
    const found = target(event);
    mark(null);
    if (!found) return;
    event.preventDefault();
    const { node } = dragged;
    guard(() => moveEntry(node, found.parentId, found.index));
  });
}
