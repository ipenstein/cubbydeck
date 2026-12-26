import { h, t, icon } from '../lib/dom.js';
import { nameOf } from '../lib/bookmarks.js';
import { bookmarkLink } from '../lib/links.js';
import { guard } from '../lib/ui.js';

const MAX_HITS = 6;

export default {
  type: 'search',
  label: 'widgetSearch',
  icon: 'search',
  color: 'slate',
  header: false,
  fields: [{ key: 'newTab', type: 'checkbox', label: 'openNewTab', default: false }],
  render({ body, config }) {
    const input = h('input', { type: 'search', placeholder: t('searchPlaceholder'), 'aria-label': t('searchPlaceholder'), autocomplete: 'off' });
    const hits = h('ul', { class: 'search-hits', hidden: true });
    const links = () => [...hits.querySelectorAll('a')];

    input.addEventListener('input', async () => {
      const query = input.value.trim();
      const found = query ? await chrome.bookmarks.search(query) : [];
      if (query !== input.value.trim()) return;
      hits.replaceChildren(...found.filter((n) => n.url).slice(0, MAX_HITS)
        .map((n) => h('li', {}, bookmarkLink(n, config.newTab, h('span', { class: 'label' }, nameOf(n))))));
      hits.hidden = !hits.children.length;
    });

    const form = h('form', { class: 'search', role: 'search', onsubmit: (event) => {
      event.preventDefault();
      const text = input.value.trim();
      // Uses the search engine that is set as default in the browser.
      if (text) guard(() => chrome.search.query({ text, disposition: config.newTab ? 'NEW_TAB' : 'CURRENT_TAB' }));
    } }, icon('search'), input, hits);

    form.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { hits.hidden = true; input.focus(); return; }
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (!step || hits.hidden) return;
      event.preventDefault();
      const stops = [input, ...links()];
      stops[(stops.indexOf(document.activeElement) + step + stops.length) % stops.length].focus();
    });
    form.addEventListener('focusout', (event) => { if (!form.contains(event.relatedTarget)) hits.hidden = true; });
    input.addEventListener('focus', () => { hits.hidden = !hits.children.length; });
    body.append(form);
  },
};
