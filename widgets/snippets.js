import { h, t, icon, iconButton, field, checkbox } from '../lib/dom.js';
import { formDialog, FormError, guard, toast } from '../lib/ui.js';

/* Content: { snippets: [{ id, title, text, hidden }] }, "hidden" keeps the text off the board. */

const SEARCH_FROM = 7; // snippets
const collator = new Intl.Collator(chrome.i18n.getUILanguage(), { numeric: true, sensitivity: 'base' });
const oneLine = (text) => text.trim().replace(/\s+/g, ' ').slice(0, 200);
const firstLine = (text) => oneLine(text.trim().split('\n', 1)[0]);
const titleOf = (item) => item.title || firstLine(item.text);

const normalize = (raw) => (Array.isArray(raw?.snippets) ? raw.snippets : [])
  .filter((x) => typeof x?.id === 'string' && typeof x.text === 'string')
  .map(({ id, title, text, hidden }) => ({ id, title: String(title ?? ''), text, hidden: hidden === true }))
  .sort((a, b) => collator.compare(titleOf(a), titleOf(b)));

function snippetForm(item) {
  const title = h('input', { type: 'text', value: item?.title ?? '' });
  const text = h('textarea', { class: 'snippet-text', rows: 8, value: item?.text ?? '' });
  const hidden = checkbox(t('snippetHide'), item?.hidden ?? false);
  text.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) text.form.requestSubmit();
  });
  return {
    content: [field(t('title'), title), field(t('snippetText'), text), hidden.el, h('p', { class: 'hint' }, t('snippetHint'))],
    values() {
      const values = { title: title.value.trim(), text: text.value, hidden: hidden.input.checked };
      if (!values.text.trim()) throw new FormError(t('snippetTextMissing'));
      if (values.hidden && !values.title) throw new FormError(t('snippetTitleMissing'));
      return values;
    },
  };
}

export default {
  type: 'snippets',
  shareable: true,
  label: 'widgetSnippets',
  icon: 'clipboard',
  color: 'blue',
  header: true,
  scrollable: true,
  confirmRemove: 'snippetsRemove',
  fields: [],
  async render({ body, data: store, setActions, id }) {
    let snippets = normalize(await store.get());

    /** Changes the latest stored snippets. The lock covers other tabs, so nothing gets lost. */
    const change = (fn) => navigator.locks.request(`snippets:${id}`, async () => {
      const next = fn(normalize(await store.get()));
      await store.set({ snippets: next });
      snippets = normalize({ snippets: next });
      paint();
    });

    const copy = (item) => guard(async () => {
      await navigator.clipboard.writeText(item.text);
      toast(t('snippetCopied', titleOf(item)));
    });

    async function edit(item) {
      const form = snippetForm(item);
      await formDialog({
        title: t(item ? 'snippetEdit' : 'snippetAdd'),
        content: form.content,
        submit: t(item ? 'save' : 'add'),
        onSubmit: async () => {
          const next = { id: item?.id ?? crypto.randomUUID(), ...form.values() };
          await change((all) => [...all.filter((x) => x.id !== next.id), next]);
        },
        extra: item && { label: t('delete'), run: async () => {
          await change((all) => all.filter((x) => x.id !== item.id));
          toast(t('medDeleted', titleOf(item)), {
            label: t('undo'), run: () => change((all) => [...all.filter((x) => x.id !== item.id), item]),
          });
        } },
      });
    }

    const input = h('input', { type: 'search', placeholder: t('snippetSearch'), 'aria-label': t('snippetSearch') });
    const search = h('div', { class: 'search snippet-search' }, icon('search'), input);
    const list = h('ul', { class: 'view-list snippets' });
    const nothing = h('p', { class: 'empty' }, t('snippetNothing'));
    const empty = h('div', { class: 'empty' }, h('p', {}, t('snippetsEmpty')),
      h('button', { type: 'button', class: 'button', onclick: () => guard(() => edit()) }, icon('plus'), t('snippetAdd')));
    body.replaceChildren(search, list, nothing, empty);

    /** Hidden texts aren't searched, a hit would tell what is in them. */
    const hits = () => {
      const words = search.hidden ? [] : input.value.toLowerCase().split(/\s+/).filter(Boolean);
      return snippets.filter((item) => {
        const content = `${item.title} ${item.hidden ? '' : item.text}`.toLowerCase();
        return words.every((word) => content.includes(word));
      });
    };
    input.addEventListener('input', () => paint());
    input.addEventListener('keydown', (e) => {
      const [first] = hits();
      if (e.key === 'Enter' && input.value.trim() && first) copy(first);
    });

    function row(item) {
      const preview = item.hidden ? '••••••••' : item.title && oneLine(item.text);
      return h('li', {},
        h('button', { type: 'button', class: 'entry', 'data-tip': '', 'aria-label': t('copyNamed', titleOf(item)), dataset: { key: item.id }, onclick: () => copy(item) },
          icon('copy'),
          h('span', { class: 'snippet' }, h('span', { class: 'label' }, titleOf(item)), preview && h('span', { class: 'preview' }, preview))),
        iconButton('edit', t('editNamed', titleOf(item)), () => guard(() => edit(item)), { class: 'icon-button edit' }));
    }

    function paint() {
      const focused = list.contains(document.activeElement) ? document.activeElement.dataset.key : null;
      search.hidden = snippets.length < SEARCH_FROM;
      const found = hits();
      list.replaceChildren(...found.map(row));
      empty.hidden = snippets.length > 0;
      nothing.hidden = !snippets.length || found.length > 0;
      if (focused) list.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
    }

    setActions(iconButton('plus', t('snippetAdd'), () => guard(() => edit())));
    paint();
    return store.onChange((value) => { snippets = normalize(value); paint(); });
  },
};
