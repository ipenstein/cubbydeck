import { h, t, field, checkbox, translatePage } from './lib/dom.js';
import { folderPicker, getFolder, nameOf, parseUrl } from './lib/bookmarks.js';
import { FormError } from './lib/ui.js';
import * as store from './lib/store.js';

translatePage();

const form = document.querySelector('#form');
const error = h('p', { class: 'form-error', role: 'alert' });

async function savedIn(url) {
  try {
    const [hit] = await chrome.bookmarks.search({ url });
    return hit && await getFolder(hit.parentId);
  } catch {
    return null; // not a searchable address
  }
}

async function init() {
  await store.load();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const { lastFolder } = await chrome.storage.local.get('lastFolder');
  const boardIds = Object.values(store.getState().widgets).map((w) => w.config.folderId).filter(Boolean);
  const existing = tab?.url ? await savedIn(tab.url) : null;

  const title = h('input', { type: 'text', value: tab?.title ?? '' });
  const url = h('input', { type: 'url', value: tab?.url ?? '' });
  const asWidget = checkbox(t('popupShowOnBoard'), true);
  const picker = await folderPicker({
    selected: lastFolder,
    boardIds,
    onchange: (id) => { asWidget.el.hidden = boardIds.includes(id); },
  });
  const submit = h('button', { type: 'submit', class: 'button primary' }, t('save'));

  form.append(
    ...(existing ? [h('p', { class: 'hint' }, t('popupExists', nameOf(existing)))] : []),
    field(t('title'), title), field(t('address'), url), picker.el, asWidget.el, error, submit);
  title.select();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    error.textContent = '';
    try {
      const href = parseUrl(url.value);
      const folderId = await picker.resolve();
      await chrome.bookmarks.create({ parentId: folderId, title: title.value.trim() || href, url: href });
      await chrome.storage.local.set({ lastFolder: folderId });
      if (!boardIds.includes(folderId) && asWidget.input.checked) {
        const widget = store.createWidget('bookmarks', { config: { folderId } });
        await store.update((s) => { s.widgets[widget.id] = widget; });
      }
      form.replaceChildren(h('p', { class: 'saved', role: 'status' }, t('popupSaved', nameOf(await getFolder(folderId)))));
      setTimeout(() => window.close(), 1200);
    } catch (e) {
      error.textContent = e instanceof FormError ? e.message : t('failed', e.message);
      submit.disabled = false;
    }
  });
}

init().catch((e) => {
  console.error(e);
  form.replaceChildren(h('p', { class: 'form-error' }, t('failed', e.message)));
});
