import { h, t } from './dom.js';
import { faviconUrl } from './bookmarks.js';
import { toast, guard } from './ui.js';

/** Link to a bookmark. Addresses a page may not link to (chrome://, file://) open through the tabs API. */
export function bookmarkLink(node, newTab, ...children) {
  const web = /^https?:/i.test(node.url);
  const script = /^javascript:/i.test(node.url);
  return h('a', {
    href: script ? '#' : node.url,
    'data-tip': true,
    target: web && newTab ? '_blank' : null,
    rel: web && newTab ? 'noopener' : null,
    draggable: 'false',
    onclick: web ? null : (event) => {
      event.preventDefault();
      if (script) toast(t('bookmarklet'));
      else if (newTab || event.ctrlKey || event.metaKey) guard(() => chrome.tabs.create({ url: node.url }));
      else guard(() => chrome.tabs.update({ url: node.url }));
    },
  }, h('img', { class: 'favicon', src: faviconUrl(node.url), alt: '', draggable: 'false', loading: 'lazy' }), ...children);
}
