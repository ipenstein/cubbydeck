import { h, t, icon } from './lib/dom.js';
import { faviconUrl, nameOf } from './lib/bookmarks.js';
import { readKept, upcoming } from './lib/calendars.js';
import { nameOf as nameOfNote, parse as notesOf } from './lib/notes.js';
import { best, excerpt, marked, wordsOf } from './lib/find.js';
import { isPage, openTabs } from './lib/links.js';
import { guard, toast } from './lib/ui.js';
import * as store from './lib/store.js';
import { LockedError } from './lib/vault.js';
import { normalize as calendarsOf, showEvent } from './widgets/calendar.js';

/*
 * Search window for bookmarks, snippets, notes and upcoming events of all profiles, opened by a shortcut. The shortcut of the browser
 * (manifest.json, background.js) also works while the address bar has the focus. Nothing that is typed gets stored.
 */
const LIMITS = { bookmark: 6, snippet: 4, note: 4, event: 4 };
const HEADINGS = { bookmark: 'quickBookmarks', snippet: 'widgetSnippets', note: 'widgetNotes', event: 'quickEvents' };

const shortUrl = (url) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');

async function readBookmarks() {
  const found = new Map(); // the same page in several folders is one hit
  const walk = (node, folder) => {
    if (node.url) {
      const key = `${node.url}\n${node.title}`;
      if (!found.has(key)) found.set(key, { kind: 'bookmark', title: nameOf(node), text: shortUrl(node.url), folder, node });
    }
    node.children?.forEach((child) => walk(child, node.title));
  };
  walk((await chrome.bookmarks.getTree())[0], '');
  return [...found.values()];
}

async function readWidgets() {
  const items = [];
  const calendars = new Map(); // two widgets can show the same one
  for (const { widget, profile } of store.everyWidget(['notes', 'snippets', 'calendar'])) {
    let content;
    try {
      content = await store.getData(widget.id);
    } catch (error) {
      if (error instanceof LockedError) continue;
      throw error;
    }
    if (widget.type === 'notes') {
      const all = notesOf(content);
      for (const note of all) {
        if (!note.text.trim() && !note.title) continue;
        const about = [all.length > 1 ? nameOfNote(note) : note.title, widget.title || t('widgetNotes')].filter(Boolean).join(' · ');
        items.push({ kind: 'note', title: [note.title, widget.title].filter(Boolean).join(' '), text: note.text, about, id: widget.id, note: note.id, profile });
      }
    }
    if (widget.type === 'calendar') for (const x of calendarsOf(content)) if (!x.hidden) calendars.set(x.url, x);
    if (widget.type === 'snippets') {
      for (const { title, text, hidden } of Array.isArray(content?.snippets) ? content.snippets : []) {
        if (typeof text !== 'string') continue;
        // Hidden texts aren't searched, a hit would tell what is in them.
        items.push({ kind: 'snippet', title: String(title || text.trim().split('\n', 1)[0].slice(0, 200)), text: hidden ? '' : text, hidden, copy: text });
      }
    }
  }
  if (calendars.size) {
    const kept = await readKept();
    for (const event of upcoming([...calendars.values()].map((x) => ({ ...x, kept: kept[x.url] })))) {
      items.push({ kind: 'event', title: event.title || t('calendarNoTitle'), text: `${event.place}\n${event.text}`, at: event.at, event });
    }
  }
  return items;
}

/** When an event begins, like "Wed, 14 May, 14:30". The year only if it is another one. */
function dateOf({ whole, at }) {
  const other = new Date(at).getFullYear() !== new Date().getFullYear();
  return new Intl.DateTimeFormat(chrome.i18n.getUILanguage(), {
    weekday: 'short', day: 'numeric', month: 'short', ...(other && { year: 'numeric' }), ...(!whole && { hour: '2-digit', minute: '2-digit' }),
  }).format(at);
}

let dialog = null;

/** showWidget(id, profileId, line, note) brings a widget into view. A second call closes the box. */
export function quickSearch(showWidget) {
  if (dialog?.open) {
    dialog.close();
    return;
  }
  dialog?.remove(); // still there if it was fading out when the tab went into the background
  let items = null; // read with the first letter
  let options = []; // [{ el, run(newTab) }] in the order shown
  let selected = 0;
  let words = [];
  let latest = Promise.resolve();

  const input = h('input', {
    type: 'text', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'quick-results', 'aria-autocomplete': 'list',
    'aria-label': t('quickSearch'), placeholder: t('quickPlaceholder'), autocomplete: 'off', spellcheck: false,
  });
  const list = h('div', { id: 'quick-results', role: 'listbox', 'aria-label': t('quickSearch'), hidden: true });
  const hint = h('p', { class: 'quick-hint' }, [['↑↓', 'quickKeySelect'], ['↵', 'quickKeyOpen'], [t('quickCtrlEnter'), 'quickKeyTab'], ['Esc', 'quickKeyClose']]
    .map(([key, label]) => h('span', {}, h('kbd', {}, key), t(label))));
  const box = h('dialog', { class: 'quick-search', 'aria-label': t('quickSearch') },
    h('div', { class: 'quick-input' }, icon('search'), input), list, hint);
  dialog = box;

  const text = (value) => marked(value, words).map((part) => (part.hit ? h('mark', {}, part.text) : part.text));
  const select = (index) => {
    selected = index;
    options.forEach(({ el }, i) => el.setAttribute('aria-selected', String(i === selected)));
    const { el } = options[selected] ?? {};
    if (el) input.setAttribute('aria-activedescendant', el.id);
    else input.removeAttribute('aria-activedescendant');
    el?.scrollIntoView({ block: 'nearest' });
  };
  const run = (option, newTab) => {
    box.close();
    guard(() => option.run(newTab));
  };

  /** One line of the results. run gets true if the user wants a new tab. */
  function option(symbol, label, about, action, act) {
    const el = h('div', { role: 'option', id: `quick-${options.length}`, 'aria-selected': 'false' },
      symbol, h('span', { class: 'quick-text' }, h('span', { class: 'label' }, label), about && h('small', {}, about)), h('span', { class: 'quick-action' }, action));
    const entry = { el, run: act };
    el.addEventListener('pointermove', () => { if (options[selected] !== entry) select(options.indexOf(entry)); });
    el.addEventListener('mousedown', (event) => event.preventDefault()); // the text field keeps the focus
    el.addEventListener('click', (event) => run(entry, event.ctrlKey || event.metaKey));
    el.addEventListener('auxclick', (event) => { if (event.button === 1) run(entry, true); });
    options.push(entry);
    return el;
  }

  const describe = {
    bookmark: ({ title, text: address, folder, node }) => option(
      h('img', { class: 'favicon', src: faviconUrl(node.url), alt: '' }),
      text(title), [...text(address), folder && ` · ${folder}`], t('open'), async (newTab) => {
        if (!isPage(node)) toast(t('bookmarklet'));
        else if (newTab) await openTabs([node]);
        else await chrome.tabs.update({ url: node.url });
      }),
    snippet: ({ title, text: content, hidden, copy }) => option(
      icon('clipboard'), text(title), hidden ? '••••••••' : text(excerpt(content, words).text), t('copy'), async () => {
        await navigator.clipboard.writeText(copy);
        toast(t('snippetCopied', title));
      }),
    note: ({ title, text: content, about, id, note, profile }) => {
      const { line, text: part } = excerpt(content, words);
      const place = [about, !profile.current && profile.name].filter(Boolean).join(' · ');
      return option(icon('note'), text(part || title), text(place), t('quickShow'), () => showWidget(id, profile.id, line, note));
    },
    event: ({ title, event }) => option(
      icon('calendar'), text(title), [dateOf(event), event.place && ' · ', ...text(event.place)], t('quickShow'), () => showEvent(event, event.first)),
  };

  async function refresh() {
    const query = input.value.trim();
    if (query) items ??= Promise.all([readBookmarks(), readWidgets()]).then((all) => all.flat());
    const all = query ? await items : [];
    if (query !== input.value.trim()) return;
    words = wordsOf(query);
    options = [];
    const groups = Object.keys(LIMITS)
      .map((kind) => ({ kind, hits: best(all.filter((x) => x.kind === kind), words, LIMITS[kind]) }))
      .filter(({ hits }) => query && hits.length)
      .sort((a, b) => a.hits[0].score - b.hits[0].score);
    list.replaceChildren(...groups.map(({ kind, hits }) => h('div', { role: 'group', 'aria-label': t(HEADINGS[kind]) },
      h('p', { 'aria-hidden': 'true' }, t(HEADINGS[kind])), hits.map(describe[kind]))));
    if (query) {
      list.append(option(icon('search'), t('quickWeb', query), null, '', (newTab) =>
        chrome.search.query({ text: query, disposition: newTab ? 'NEW_TAB' : 'CURRENT_TAB' })));
    }
    list.hidden = !query;
    input.setAttribute('aria-expanded', String(Boolean(query)));
    select(0);
    list.scrollTop = 0;
  }
  input.addEventListener('input', () => { latest = guard(refresh); });

  box.addEventListener('keydown', async (event) => {
    if (event.isComposing) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && options.length) {
      event.preventDefault();
      select((selected + step + options.length) % options.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const newTab = event.ctrlKey || event.metaKey;
      await latest; // typed faster than the results appear
      if (box.open && options[selected]) run(options[selected], newTab);
    } else if (event.key === 'Tab') {
      event.preventDefault(); // there is nothing else to focus
    }
  });
  box.addEventListener('click', (event) => { if (event.target === box) box.close(); });
  box.addEventListener('close', () => {
    box.inert = true; // while it fades out
    Promise.allSettled(box.getAnimations().map((a) => a.finished)).then(() => box.remove());
  });
  document.body.append(box);
  box.showModal();
  input.focus();
}
