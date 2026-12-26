import { h, t, icon, iconButton, field } from '../lib/dom.js';
import { getFolder, nameOf, onBookmarksChanged, parseUrl } from '../lib/bookmarks.js';
import { bookmarkLink } from '../lib/links.js';
import { formDialog, guard, toast } from '../lib/ui.js';

function bookmarkForm(node) {
  const title = h('input', { type: 'text', value: node?.title ?? '' });
  const url = h('input', { type: 'url', value: node?.url ?? '', placeholder: 'https://' });
  return {
    content: [field(t('address'), url), field(t('title'), title)],
    values: () => {
      const href = parseUrl(url.value);
      return { url: href, title: title.value.trim() || new URL(href).hostname || href };
    },
  };
}

function addBookmark(parentId) {
  const form = bookmarkForm();
  formDialog({
    title: t('addBookmark'),
    content: form.content,
    submit: t('add'),
    onSubmit: () => chrome.bookmarks.create({ parentId, ...form.values() }),
  });
}

function editBookmark(node) {
  const form = bookmarkForm(node);
  formDialog({
    title: t('editBookmark'),
    content: form.content,
    submit: t('save'),
    onSubmit: () => chrome.bookmarks.update(node.id, form.values()),
    extra: { label: t('delete'), run: async () => {
      const [{ parentId, index, title, url }] = await chrome.bookmarks.get(node.id);
      await chrome.bookmarks.remove(node.id);
      toast(t('bookmarkDeleted', nameOf(node)), {
        label: t('undo'),
        run: async () => {
          // The folder may have become shorter in the meantime.
          const { length } = await chrome.bookmarks.getChildren(parentId);
          await chrome.bookmarks.create({ parentId, index: Math.min(index, length), title, url });
        },
      });
    } },
  });
}

export default {
  type: 'bookmarks',
  label: 'widgetBookmarks',
  icon: 'bookmark',
  color: 'blue',
  header: true,
  scrollable: true,
  fields: [
    { key: 'folderId', type: 'folder', label: 'folder', default: '' },
    { key: 'view', type: 'select', label: 'view', default: 'list',
      options: [['list', 'viewList'], ['tiles', 'viewTiles'], ['icons', 'viewIcons']] },
    { key: 'newTab', type: 'checkbox', label: 'openNewTab', default: false },
  ],
  async render({ body, config, setTitle, setActions, openSettings }) {
    let currentId = config.folderId;
    let run = 0;

    const item = (node) => {
      const label = h('span', { class: 'label' }, nameOf(node));
      if (!node.url) {
        return h('li', {}, h('button', { type: 'button', class: 'entry', 'data-tip': true, onclick: () => open(node.id) },
          icon('folder'), label));
      }
      const link = bookmarkLink(node, config.newTab, label);
      link.classList.add('entry');
      return h('li', {}, link, iconButton('edit', t('editNamed', nameOf(node)), () => editBookmark(node), { class: 'icon-button edit' }));
    };

    async function open(id) {
      currentId = id;
      await refresh();
      body.scrollTop = 0;
      body.querySelector('.entry, .crumb')?.focus();
    }

    async function refresh() {
      const mine = ++run;
      const root = await getFolder(config.folderId);
      let folder = currentId === config.folderId ? root : await getFolder(currentId);
      if (mine !== run) return;
      if (!folder) {
        folder = root;
        currentId = config.folderId;
      }
      if (!root) {
        setActions();
        body.replaceChildren(h('div', { class: 'empty' }, h('p', {}, t('folderMissing')),
          h('button', { type: 'button', class: 'button', onclick: openSettings }, t('chooseFolder'))));
        return;
      }
      setTitle(nameOf(root));
      setActions(iconButton('plus', t('addBookmark'), () => addBookmark(currentId)));
      const parts = [];
      if (folder.id !== root.id) {
        const [parent] = await chrome.bookmarks.get(folder.parentId);
        if (mine !== run) return;
        parts.push(h('button', { type: 'button', class: 'crumb', 'data-tip': true, 'aria-label': t('back', nameOf(parent)), onclick: () => open(parent.id) },
          icon('back'), h('span', { class: 'label' }, nameOf(folder))));
      }
      parts.push(folder.children.length
        ? h('ul', { class: `bookmarks view-${config.view}` }, folder.children.map(item))
        : h('p', { class: 'empty' }, t('folderEmpty')));
      body.replaceChildren(...parts);
    }

    await refresh();
    return onBookmarksChanged(() => guard(refresh));
  },
};
