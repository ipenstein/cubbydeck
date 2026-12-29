/*
 * Parks tabs: stores their addresses as a session, closes them and opens them again later.
 *
 * session  { id, at, name, tabs: [{ url, title, group }], groups: [{ title, color }] }
 *          "group" is an index into groups or null
 */
export const PERMISSIONS = { permissions: ['tabs', 'tabGroups'] };
export const hasPermission = () => chrome.permissions.contains(PERMISSIONS);
export const askPermission = () => chrome.permissions.request(PERMISSIONS); // only works directly in a click

export const COLORS = {
  grey: '#80868b', blue: '#1a73e8', red: '#d93025', yellow: '#f0a500', green: '#1e8e3e',
  pink: '#d01884', purple: '#9334e6', cyan: '#12a4af', orange: '#fa903e',
};

/** Brings stored data into a complete shape. */
export function normalize(raw) {
  const sessions = (Array.isArray(raw?.sessions) ? raw.sessions : []).flatMap((s) => {
    const groups = (Array.isArray(s?.groups) ? s.groups : [])
      .map((g) => ({ title: String(g?.title ?? ''), color: Object.hasOwn(COLORS, g?.color) ? g.color : 'grey' }));
    const tabs = (Array.isArray(s?.tabs) ? s.tabs : []).filter((x) => typeof x?.url === 'string' && URL.canParse(x.url))
      .map((x) => ({ url: x.url, title: String(x.title ?? ''), group: groups[x.group] ? x.group : null }));
    if (typeof s?.id !== 'string' || !tabs.length) return [];
    return [{ id: s.id, at: Number.isFinite(s.at) ? s.at : 0, name: String(s.name ?? ''), tabs, groups }];
  });
  return { sessions };
}

const isStartPage = (url) => /^(chrome|edge|brave|vivaldi|opera):\/\/(newtab|startpage|new-tab-page)|^about:(newtab|home|privatebrowsing)/.test(url)
  || url.startsWith(chrome.runtime.getURL(''));

/** Tabs of this window that can be parked. Pinned tabs, start pages and empty tabs stay open. */
export async function parkableTabs() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  return tabs.filter(({ url, pinned }) => url && !pinned && !isStartPage(url) && url !== 'about:blank');
}

/** Session made of open tabs, with their tab groups. */
export async function toSession(tabs) {
  const ids = [...new Set(tabs.map((x) => x.groupId))].filter((id) => id !== chrome.tabGroups.TAB_GROUP_ID_NONE);
  const groups = await Promise.all(ids.map(async (id) => {
    const { title, color } = await chrome.tabGroups.get(id);
    return { title: title ?? '', color };
  }));
  return {
    id: crypto.randomUUID(),
    at: Date.now(),
    name: '',
    tabs: tabs.map(({ url, title, groupId }) => ({ url, title: title || url, group: ids.includes(groupId) ? ids.indexOf(groupId) : null })),
    groups,
  };
}

/** Closes tabs one by one, as one that is gone already would keep all others open. */
export const closeTabs = (tabs) => Promise.allSettled(tabs.map(({ id }) => chrome.tabs.remove(id)));

/** Opens the tabs of a session in the background and restores its groups. Returns those that failed. */
export async function openSession({ tabs, groups }) {
  const failed = [];
  const members = groups.map(() => []);
  for (const parked of tabs) {
    try {
      const { id } = await chrome.tabs.create({ url: parked.url, active: false });
      if (parked.group !== null) members[parked.group].push(id);
    } catch {
      failed.push(parked); // an address the browser doesn't open for extensions
    }
  }
  for (const [i, tabIds] of members.entries()) {
    if (!tabIds.length) continue;
    const groupId = await chrome.tabs.group({ tabIds });
    if (chrome.tabGroups) await chrome.tabGroups.update(groupId, groups[i]);
  }
  return failed;
}
