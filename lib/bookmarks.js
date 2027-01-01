import { h, t, select, field } from './dom.js';
import { FormError } from './ui.js';
import { isFirefox } from './browser.js';

const ROOT_TYPES = {
  1: 'bookmarks-bar', 2: 'other', 3: 'mobile',
  toolbar_____: 'bookmarks-bar', unfiled_____: 'other', mobile______: 'mobile', menu________: 'menu', // Firefox
};
const rootType = (node) => node.folderType ?? ROOT_TYPES[node.id] ?? node.id;

export const nameOf = (node) => node.title || node.url || t('unnamed');

const LETTER_COLORS = ['#a8451f', '#0f6b63', '#1d56b8', '#7a3aa8', '#a82a4e', '#4a6b14', '#1a6690', '#8a5c0a'];

const faviconUrl = (pageUrl, size = 32) => {
  const url = new URL(chrome.runtime.getURL('/_favicon/'));
  url.searchParams.set('pageUrl', pageUrl);
  url.searchParams.set('size', size);
  return url.href;
};

/** Icon of a page. Firefox doesn't give its icons to extensions, there it is a letter. */
export function favicon(url, title) {
  if (!isFirefox) return h('img', { class: 'favicon', src: faviconUrl(url), alt: '', draggable: 'false', loading: 'lazy' });
  const host = URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, '') : '';
  const letter = [...(title || host).matchAll(/[\p{L}\p{N}]/gu)][0]?.[0].toUpperCase() ?? '•';
  const color = [...host].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 9973, 7) % LETTER_COLORS.length;
  return h('span', { class: 'favicon letter', style: `--letter: ${LETTER_COLORS[color]}`, 'aria-hidden': 'true' }, letter);
}

/** All folders as { id, name, depth, path }. The path identifies a folder across browser profiles. */
export async function listFolders() {
  const [root] = await chrome.bookmarks.getTree();
  const result = [];
  const walk = (node, depth, parentPath) => {
    if (node.url) return;
    const path = [...parentPath, depth === 0 ? rootType(node) : node.title];
    result.push({ id: node.id, name: nameOf(node), depth, path, unmodifiable: node.unmodifiable });
    node.children?.forEach((child) => walk(child, depth + 1, path));
  };
  root.children.forEach((node) => walk(node, 0, []));
  return result;
}

/** Folder with its children, or null if it no longer exists. */
export async function getFolder(id) {
  if (!id) return null;
  try {
    const [node] = await chrome.bookmarks.getSubTree(id);
    return node.url ? null : node;
  } catch {
    return null;
  }
}

/** Creates a folder outside the bookmarks bar, so the bar doesn't fill up. */
export async function createFolder(title) {
  const [root] = await chrome.bookmarks.getTree();
  const parent = root.children.find((n) => rootType(n) === 'other') ?? root.children[0];
  return chrome.bookmarks.create({ parentId: parent.id, title });
}

export function parseUrl(input) {
  const text = input.trim();
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/:]+:\d+(\/|$)/.test(text);
  try {
    if (!text || /\s/.test(text) && !hasScheme) throw 0;
    return new URL(hasScheme ? text : `https://${text}`).href;
  } catch {
    throw new FormError(t('urlInvalid'));
  }
}

const NEW = 'new';

/**
 * Folder select with a "new folder" option, accepts tells which folders are offered. resolve() returns the id and creates the folder if needed.
 */
export async function folderPicker({ selected, boardIds = [], accepts = () => true, onchange } = {}) {
  const folders = (await listFolders()).filter(accepts);
  const option = (f, indent) =>
    h('option', { value: f.id }, (indent ? '\u00a0\u00a0\u00a0'.repeat(f.depth) : '') + f.name);
  const onBoard = folders.filter((f) => boardIds.includes(f.id));
  const rest = folders.filter((f) => !boardIds.includes(f.id));

  const list = select([], '');
  if (onBoard.length) {
    list.append(h('optgroup', { label: t('onBoard') }, onBoard.map((f) => option(f, false))));
  }
  list.append(h('optgroup', { label: t('allFolders') }, rest.map((f) => option(f, true))));
  list.append(h('option', { value: NEW }, t('newFolder')));
  list.value = folders.some((f) => f.id === selected) ? selected : (onBoard[0] ?? folders[0])?.id ?? NEW;

  const name = h('input', { type: 'text' });
  const nameField = field(t('newFolderName'), name);
  let created;
  const update = () => {
    nameField.hidden = list.value !== NEW;
    onchange?.(list.value);
  };
  list.addEventListener('change', () => { update(); if (!nameField.hidden) name.focus(); });
  update();

  return {
    el: h('div', { class: 'stack' }, field(t('folder'), list), nameField),
    get value() { return list.value; },
    async resolve() {
      if (list.value !== NEW) return list.value;
      const title = name.value.trim();
      if (!title) throw new FormError(t('newFolderNameMissing'));
      // A retry after a later error must not create the folder twice.
      if (created?.title !== title) created = await createFolder(title);
      return created.id;
    },
  };
}

const subscribers = new Set();
let timer;
const notify = () => {
  clearTimeout(timer);
  timer = setTimeout(() => subscribers.forEach((fn) => fn()), 60);
};
for (const name of ['onCreated', 'onRemoved', 'onChanged', 'onMoved', 'onChildrenReordered', 'onImportEnded']) {
  chrome.bookmarks[name]?.addListener(notify);
}

export function onBookmarksChanged(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}
