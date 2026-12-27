import { h, t, icon, iconButton, field } from '../lib/dom.js';
import { parseUrl } from '../lib/bookmarks.js';
import { formDialog, FormError, guard, toast } from '../lib/ui.js';
import { distance } from '../lib/tools.js';
import * as reader from '../lib/feeds.js';

const lang = chrome.i18n.getUILanguage();
const MAX_READ = 400; // remembered links that have been opened
const CHECK_EVERY = 5 * 60000; // ms

const relative = new Intl.RelativeTimeFormat(lang, { numeric: 'auto', style: 'short' });
const ago = (date) => relative.format(...distance(date - Date.now()));
const exact = (date) => new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(date);

function normalize(raw) {
  const feeds = (Array.isArray(raw?.feeds) ? raw.feeds : [])
    .filter((f) => typeof f?.url === 'string' && /^https?:/.test(f.url) && URL.canParse(f.url))
    .map((f) => ({ url: f.url, name: String(f.name ?? '') }));
  return { feeds, read: Array.isArray(raw?.read) ? raw.read.filter((x) => typeof x === 'string') : [] };
}

export default {
  type: 'feeds',
  shareable: true,
  label: 'widgetFeeds',
  icon: 'feed',
  color: 'orange',
  header: true,
  scrollable: true,
  fields: [
    { key: 'order', type: 'select', label: 'feedOrder', default: 'time', options: [['time', 'feedByTime'], ['source', 'feedBySource']] },
    { key: 'count', type: 'number', label: 'feedCount', default: 12, min: 3, max: 100 },
    { key: 'minutes', type: 'number', label: 'feedMinutes', default: 30, min: 10, max: 1440 },
    { key: 'newTab', type: 'checkbox', label: 'openNewTab', default: true },
  ],
  async render({ body, config, data: store, setActions, id }) {
    let state = normalize(await store.get());
    let errors = {};
    let access = true;
    let loading = false;

    const change = (fn) => navigator.locks.request(`feeds:${id}`, async () => {
      const next = normalize(await store.get());
      fn(next);
      await store.set(next);
      state = next;
    });
    const urls = () => state.feeds.map((f) => f.url);

    /* ---------- Sources ---------- */

    function addFeed() {
      const address = h('input', { type: 'url', placeholder: 'https://' });
      let other = null; // address of a feed on another site, found in the first attempt
      address.addEventListener('input', () => { other = null; });
      formDialog({
        title: t('feedAdd'),
        content: [field(t('feedAddress'), address), h('p', { class: 'hint' }, t('feedAddHint'))],
        submit: t('add'),
        onSubmit: async () => {
          const url = other ?? parseUrl(address.value);
          if (!/^https?:/.test(url)) throw new FormError(t('urlInvalid'));
          // First of all, as the browser only accepts the question right in the click.
          if (!await reader.askAccess([url])) throw new FormError(t('feedNoAccess'));
          let feed;
          try {
            feed = await reader.discover(url);
          } catch (error) {
            throw error instanceof reader.FeedError ? new FormError(t(error.message)) : error;
          }
          if (feed.needs) {
            other = feed.needs;
            throw new FormError(t('feedOtherSite', new URL(other).hostname));
          }
          if (urls().includes(feed.url)) throw new FormError(t('feedExists', feed.title));
          await reader.keep(feed.url, feed);
          await change((s) => s.feeds.push({ url: feed.url, name: reader.shortName(feed.title) }));
          access = await reader.hasAccess(urls());
          await paint();
        },
      });
    }

    function manage() {
      const rows = h('div', { class: 'feed-rows' }, state.feeds.map(({ url, name }) => {
        const row = h('div', { dataset: { url } },
          h('input', { type: 'text', value: name, 'aria-label': t('feedName', url) }),
          iconButton('close', t('feedRemove', name), () => row.remove()), h('span', { class: 'label' }, url));
        return row;
      }));
      formDialog({
        title: t('feedManage'),
        content: [rows],
        submit: t('save'),
        onSubmit: async () => {
          const names = Object.fromEntries([...rows.children].map((row) => [row.dataset.url, row.querySelector('input').value.trim()]));
          const shown = urls();
          await change((s) => {
            // A feed added in another tab meanwhile isn't in the form and stays.
            s.feeds = s.feeds.filter((f) => f.url in names || !shown.includes(f.url))
              .map((f) => ({ ...f, name: names[f.url] || f.name }));
          });
          await paint();
        },
      });
    }

    /* ---------- Entries ---------- */

    function row(item, withSource) {
      const link = h('a', {
        class: `feed-item${state.read.includes(item.link) ? ' read' : ''}`, href: item.link,
        target: config.newTab ? '_blank' : null, rel: 'noopener noreferrer', draggable: 'false',
      }, h('span', { class: 'feed-title' }, item.title),
      h('span', { class: 'feed-meta', 'data-tip': item.date ? exact(item.date) : null }, [withSource && item.source, item.date && ago(item.date)].filter(Boolean).join(' · ')));
      const markRead = (event) => {
        if (event.type === 'auxclick' && event.button !== 1) return;
        link.classList.add('read');
        guard(() => change((s) => { s.read = [item.link, ...s.read.filter((x) => x !== item.link)].slice(0, MAX_READ); }));
      };
      link.addEventListener('click', markRead);
      link.addEventListener('auxclick', markRead);
      return h('li', {}, link);
    }

    async function paint() {
      const kept = await reader.readKept();
      const feeds = state.feeds.map(({ url, name }) => ({ url, name: name || kept[url]?.title || new URL(url).hostname, items: kept[url]?.items ?? [] }));
      const refreshButton = iconButton('restart', t('feedRefresh'), () => guard(() => update(0)));
      refreshButton.classList.toggle('spinning', loading);
      const add = iconButton('plus', t('feedAdd'), addFeed);
      setActions(...(state.feeds.length ? [add, iconButton('edit', t('feedManage'), manage), refreshButton] : [add]));

      if (!feeds.length) {
        body.replaceChildren(h('div', { class: 'empty' }, h('p', {}, t('feedEmpty')), h('button', { type: 'button', class: 'button', onclick: addFeed }, icon('plus'), t('feedAdd'))));
        return;
      }
      const parts = [];
      if (!access) {
        parts.push(h('div', { class: 'notice' }, h('span', {}, t('feedAccessMissing')), h('button', { type: 'button', class: 'button small', onclick: () => {
          reader.askAccess(urls()).then((granted) => {
            access = granted;
            return granted ? update(0) : toast(t('feedNoAccess'));
          }).catch((error) => toast(t('failed', error.message)));
        } }, t('parkingAllow'))));
      }
      const list = (items, withSource) => h('ul', { class: 'feed-list' }, items.map((item) => row(item, withSource)));
      if (config.order === 'time') {
        const items = reader.merge(feeds).slice(0, config.count);
        parts.push(items.length ? list(items, feeds.length > 1) : h('p', { class: 'empty' }, t(loading ? 'feedLoading' : 'feedNoItems')));
      } else {
        for (const feed of feeds) {
          parts.push(h('h3', { class: 'feed-source' }, feed.name),
            feed.items.length ? list(reader.merge([feed]).slice(0, config.count), false) : h('p', { class: 'empty' }, t('feedNoItems')));
        }
      }
      for (const { url, name } of feeds) {
        if (access && errors[url]) parts.push(h('p', { class: 'feed-error' }, `${name}: ${t(errors[url])}`));
      }
      const { scrollTop } = body;
      body.replaceChildren(...parts);
      body.scrollTop = scrollTop;
    }

    /** Loads what is older than maxAge and shows it. */
    async function update(maxAge = config.minutes * 60000) {
      if (!state.feeds.length || !access || loading) return;
      loading = true;
      await paint();
      try {
        errors = await reader.refresh(urls(), maxAge);
      } finally {
        loading = false;
        await paint();
      }
    }

    if (state.feeds.length) access = await reader.hasAccess(urls());
    await paint();
    guard(update);

    const check = () => { if (!document.hidden) guard(update); };
    const timer = setInterval(check, CHECK_EVERY);
    document.addEventListener('visibilitychange', check);
    const stop = store.onChange((value) => {
      state = normalize(value);
      guard(paint);
    });
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      stop();
    };
  },
};
