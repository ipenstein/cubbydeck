import { h, t } from './dom.js';
import { faviconUrl, nameOf } from './bookmarks.js';
import { formDialog, guard, toast } from './ui.js';

const MANY = 15; // tabs, more are only opened after a question
const isScript = (node) => /^javascript:/i.test(node.url);

/** Whether a bookmark can be opened in a tab: neither a folder nor a script. */
export const isPage = (node) => Boolean(node.url) && !isScript(node);

/** Opens pages in the background, next to this tab. */
export async function openTabs(nodes) {
  const here = await chrome.tabs.getCurrent();
  const position = (i) => (here ? { index: here.index + 1 + i, openerTabId: here.id } : {});
  for (const [i, { url }] of nodes.entries()) await chrome.tabs.create({ url, active: false, ...position(i) });
}

/** Opens the pages directly in a folder, not those in its subfolders. */
export async function openAll(folder) {
  const pages = (await chrome.bookmarks.getChildren(folder.id)).filter(isPage);
  if (pages.length > MANY) {
    const confirmed = await formDialog({
      title: t('openAllTitle'), content: [h('p', {}, t('openAllText', nameOf(folder), pages.length))], submit: t('open'),
    });
    if (!confirmed) return;
  }
  await openTabs(pages);
}

/** Link to a bookmark. Addresses a page may not link to (chrome://, file://) open through the tabs API. */
export function bookmarkLink(node, newTab, ...children) {
  const web = /^https?:/i.test(node.url);
  const script = isScript(node);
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
