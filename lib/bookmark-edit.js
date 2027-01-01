import { h, t, field } from './dom.js';
import { folderPicker, nameOf, parseUrl } from './bookmarks.js';
import { isFirefox } from './browser.js';
import { formDialog, FormError, toast } from './ui.js';

/* Restored entries get new ids. Old id -> new id, so that later undos still find them. */
const renewed = new Map();
const currentId = (id) => (renewed.has(id) ? currentId(renewed.get(id)) : id);

/** The folder may have become shorter in the meantime. */
const fit = async (parentId, index) => Math.min(index, (await chrome.bookmarks.getChildren(parentId)).length);

function form(node, isFolder) {
  const title = h('input', { type: 'text', value: node?.title ?? '' });
  if (isFolder) {
    return {
      content: [field(t('folderName'), title)],
      values: () => {
        if (!title.value.trim()) throw new FormError(t('newFolderNameMissing'));
        return { title: title.value.trim() };
      },
    };
  }
  const url = h('input', { type: 'url', value: node?.url ?? '', placeholder: 'https://' });
  return {
    content: [field(t('address'), url), field(t('title'), title)],
    values: () => {
      const href = parseUrl(url.value);
      return { url: href, title: title.value.trim() || new URL(href).hostname || href };
    },
  };
}

export function addEntry(parentId, isFolder) {
  const { content, values } = form(null, isFolder);
  return formDialog({
    title: t(isFolder ? 'addFolder' : 'addBookmark'),
    content,
    submit: t('add'),
    onSubmit: () => chrome.bookmarks.create({ parentId, ...values() }),
  });
}

/** Moves an entry in the browser. index counts the entry itself if it stays in its folder, as in Chrome but not in Firefox. */
async function move(id, { parentId, index }) {
  if (isFirefox && index !== undefined) {
    const [now] = await chrome.bookmarks.get(id);
    if (now.parentId === parentId && index > now.index) index -= 1;
  }
  await chrome.bookmarks.move(id, { parentId, ...(index === undefined ? {} : { index }) });
}

/** Moves an entry within its folder. "to" is its index afterwards, while Chrome counts the entry itself too. */
async function reorder(id, to) {
  const [{ parentId, index }] = await chrome.bookmarks.get(id);
  const last = (await chrome.bookmarks.getChildren(parentId)).length - 1;
  const goal = Math.min(to, last);
  if (goal !== index) await move(id, { parentId, index: goal > index ? goal + 1 : goal });
}

/** Changes the position without a mouse. It is saved with the dialog. */
function positionControl(index, count) {
  let to = index;
  const text = h('output', {});
  const button = (label, step) => h('button', { type: 'button', class: 'button', onclick: () => { to += step; show(); } }, t(label));
  const buttons = [button('moveForward', -1), button('moveBack', 1)];
  const show = () => {
    text.textContent = t('positionOf', to + 1, count);
    const ends = [to === 0, to === count - 1];
    // A disabled button would lose the focus, so it goes to the other one.
    const lost = buttons.findIndex((b, i) => ends[i] && b === document.activeElement);
    buttons.forEach((b, i) => { b.disabled = ends[i]; });
    if (lost >= 0) buttons[1 - lost].focus();
  };
  show();
  return {
    el: h('div', { class: 'field', role: 'group', 'aria-label': t('position') },
      h('span', {}, t('position')), h('div', { class: 'position' }, text, buttons)),
    get value() { return to; },
  };
}

/** onRestored gets a map from old to new ids. */
export async function editEntry(node, onRestored) {
  const isFolder = !node.url;
  const { content, values } = form(node, isFolder);
  const [{ parentId, index }] = await chrome.bookmarks.get(node.id);
  const { length } = await chrome.bookmarks.getChildren(parentId);
  const position = length > 1 ? positionControl(index, length) : null;
  return formDialog({
    title: t(isFolder ? 'editFolder' : 'editBookmark'),
    content: [...content, position?.el].filter(Boolean),
    submit: t('save'),
    onSubmit: async () => {
      await chrome.bookmarks.update(node.id, values());
      if (position && position.value !== index) await reorder(node.id, position.value);
    },
    extra: { label: t('delete'), run: () => removeEntry(node, onRestored) },
  });
}

const countInside = (node) => (node.children ?? []).reduce((sum, child) => sum + 1 + countInside(child), 0);

async function restore({ id, title, url, children }, parentId, index, ids) {
  const created = await chrome.bookmarks.create({ parentId, title, url, ...(index === undefined ? {} : { index }) });
  ids.set(id, created.id);
  for (const child of children ?? []) await restore(child, created.id, undefined, ids);
}

/** Asks before deleting a folder that isn't empty. onRestored as for editEntry. */
export async function removeEntry({ id }, onRestored) {
  const [node] = await chrome.bookmarks.getSubTree(id);
  const count = countInside(node);
  if (count) {
    const confirmed = await formDialog({
      title: t('deleteFolder'), content: [h('p', {}, t('deleteFolderText', nameOf(node), count))], submit: t('delete'),
    });
    if (!confirmed) return;
  }
  // Read again, something may have been added while the question was open.
  const [last] = await chrome.bookmarks.getSubTree(id);
  await chrome.bookmarks.removeTree(id);
  toast(t('bookmarkDeleted', nameOf(last)), {
    label: t('undo'),
    run: async () => {
      const parentId = currentId(last.parentId);
      const ids = new Map();
      await restore(last, parentId, await fit(parentId, last.index), ids);
      ids.forEach((now, before) => renewed.set(before, now));
      await onRestored(ids);
    },
  });
}

/** Moves an entry to another place. index counts the entry itself if it stays in its folder, undefined is the end. */
export async function moveEntry(node, parentId, index) {
  const [from] = await chrome.bookmarks.get(node.id);
  await move(node.id, { parentId, index });
  if (from.parentId === parentId) return;
  const [folder] = await chrome.bookmarks.get(parentId);
  toast(t('bookmarkMoved', nameOf(node), nameOf(folder)), {
    label: t('undo'),
    run: async () => {
      const home = currentId(from.parentId);
      await move(currentId(node.id), { parentId: home, index: await fit(home, from.index) });
    },
  });
}

/** Ids of an entry and everything in it. */
export const idsIn = (node) => [node.id, ...(node.children ?? []).flatMap(idsIn)];

/** Asks for the folder to move an entry to, where it becomes the last one. */
export async function chooseFolderFor({ id }) {
  const [node] = await chrome.bookmarks.getSubTree(id);
  const inside = new Set(idsIn(node)); // a folder can't go into itself
  const picker = await folderPicker({ selected: node.parentId, accepts: (f) => !f.unmodifiable && !inside.has(f.id) });
  return formDialog({
    title: t('moveNamed', nameOf(node)),
    content: [picker.el],
    submit: t('moveSubmit'),
    onSubmit: async () => {
      const folder = await picker.resolve();
      if (folder !== node.parentId) await moveEntry(node, folder);
    },
  });
}
