import { h, t, icon, iconButton } from '../lib/dom.js';
import { getFolder, nameOf, onBookmarksChanged } from '../lib/bookmarks.js';
import { acceptDrops, makeDraggable } from '../lib/bookmark-drag.js';
import { addEntry, chooseFolderFor, editEntry, removeEntry } from '../lib/bookmark-edit.js';
import { bookmarkLink, isPage, openAll, openTabs } from '../lib/links.js';
import { guard, popupMenu, toast } from '../lib/ui.js';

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
  async render({ body, config, setTitle, setActions, openSettings, replaceFolders }) {
    let currentId = config.folderId;
    let shown = null; // folder on display, with its children
    let run = 0;

    const menu = popupMenu(t('addEntry'), [
      ['bookmark', t('bookmark'), () => addEntry(currentId, false)],
      ['folder', t('folder'), () => addEntry(currentId, true)],
    ]);

    const entryMenu = popupMenu(t('entryMenu'));
    const entryActions = (node) => {
      const pages = (node.children ?? []).filter(isPage).length;
      const open = [
        isPage(node) && ['external', t('openInTab'), () => openTabs([node])],
        node.url && ['copy', t('copyAddress'), async () => {
          await navigator.clipboard.writeText(node.url);
          toast(t('copied'));
        }],
        pages > 0 && ['external', t('openAll', pages), () => openAll(node)],
      ].filter(Boolean);
      return [...open, ...(open.length ? [null] : []),
        ['edit', t('edit'), () => editEntry(node, replaceFolders)],
        ['folder', t('moveTo'), () => chooseFolderFor(node)],
        ['trash', t('delete'), () => removeEntry(node, replaceFolders)]];
    };

    const item = (node) => {
      const label = h('span', { class: 'label' }, nameOf(node));
      const entry = node.url
        ? bookmarkLink(node, config.newTab, label)
        : h('button', { type: 'button', 'data-tip': true, onclick: () => open(node.id) }, icon('folder'), label);
      entry.classList.add('entry');
      if (node.unmodifiable) return h('li', {}, entry);
      const li = h('li', {}, entry, iconButton('edit', t('editNamed', nameOf(node)),
        () => guard(() => editEntry(node, replaceFolders)), { class: 'icon-button edit' }));
      li.addEventListener('contextmenu', (event) => {
        if (event.shiftKey) return; // for the menu of the browser
        entryMenu.openAt(event, entryActions(node));
      });
      makeDraggable(li, node);
      return li;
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
      shown = folder;
      if (!root) {
        setActions();
        body.replaceChildren(h('div', { class: 'empty' }, h('p', {}, t('folderMissing')),
          h('button', { type: 'button', class: 'button', onclick: openSettings }, t('chooseFolder'))));
        return;
      }
      setTitle(nameOf(root));
      const add = iconButton('plus', t('addEntry'));
      menu.attach(add);
      setActions(add);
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

    acceptDrops(body, () => shown);
    await refresh();
    const unsubscribe = onBookmarksChanged(() => guard(refresh));
    return () => { unsubscribe(); menu.remove(); entryMenu.remove(); };
  },
};
