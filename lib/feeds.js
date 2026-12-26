/*
 * Reads RSS and Atom feeds. Their entries are kept in "feeds" in the storage: { url: { at, title, items } }, shared
 * by all tabs and widgets, so that opening tabs doesn't cause requests.
 *
 * item  { title, link, date }  date in ms or null
 */
const KEEP = 40; // entries per feed
const FORGET = 14 * 86400000; // ms after which the entries of an unused feed are dropped
const TIMEOUT = 15000;

/** Error whose message is a key of _locales. */
export class FeedError extends Error {}

/* ---------- Access ---------- */

/**
 * Patterns that cover a site with all its subdomains, as feeds often redirect to one of them. The schemes are
 * written out, Chrome refuses "*://" although the manifest allows both.
 */
export function originsOfSite(url) {
  const { hostname, protocol } = new URL(url);
  const site = hostname.replace(/^www\./, '');
  const plain = /^[\d.]+$|:|^localhost$|^[^.]+$/.test(site); // no subdomains below addresses and local names
  // Sites with http often redirect to https.
  return (protocol === 'http:' ? ['http', 'https'] : ['https']).map((scheme) => `${scheme}://${plain ? site : `*.${site}`}/*`);
}
const originsOf = (urls) => ({ origins: [...new Set(urls.flatMap(originsOfSite))] });
export const hasAccess = (urls) => chrome.permissions.contains(originsOf(urls));
/** Has to be called right in a click. */
export const askAccess = (urls) => chrome.permissions.request(originsOf(urls));

/* ---------- Reading ---------- */

const plainText = (html) => new DOMParser().parseFromString(html, 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
const child = (el, ...names) => [...el.children].find((c) => names.includes(c.localName));
const textOf = (el, ...names) => child(el, ...names)?.textContent.trim() ?? '';

function webAddress(value, base) {
  if (!value || !URL.canParse(value, base)) return null;
  const { href, protocol } = new URL(value, base);
  return protocol === 'http:' || protocol === 'https:' ? href : null;
}

/** Parses RSS 0.9x to 2.0, RSS 1.0 and Atom. Returns { title, items } or null if the text is no feed. */
export function parseFeed(text, base) {
  const xml = new DOMParser().parseFromString(text.trimStart(), 'text/xml');
  const root = xml.documentElement;
  if (xml.querySelector('parsererror') || !['rss', 'RDF', 'feed'].includes(root.localName)) return null;
  const atom = root.localName === 'feed';
  const channel = atom ? root : child(root, 'channel');
  if (!channel) return null;
  const entries = [...(root.localName === 'RDF' ? root : channel).children].filter((el) => el.localName === (atom ? 'entry' : 'item'));

  const items = entries.flatMap((entry) => {
    let address;
    if (atom) {
      const links = [...entry.children].filter((el) => el.localName === 'link');
      address = (links.find((l) => (l.getAttribute('rel') ?? 'alternate') === 'alternate') ?? links[0])?.getAttribute('href');
    } else {
      const guid = child(entry, 'guid');
      address = textOf(entry, 'link') || (guid?.getAttribute('isPermaLink') !== 'false' && guid?.textContent.trim());
    }
    const link = webAddress(address, base);
    const time = Date.parse(textOf(entry, 'pubDate', 'published', 'date') || textOf(entry, 'updated'));
    const title = plainText(textOf(entry, 'title')) || plainText(textOf(entry, 'description', 'summary', 'content')).slice(0, 120);
    // A date in the future would stay on top forever.
    return link && title ? [{ title, link, date: Number.isNaN(time) ? null : Math.min(time, Date.now()) }] : [];
  });
  return { title: plainText(textOf(channel, 'title')) || new URL(base).hostname, items: items.slice(0, KEEP) };
}

/** Addresses of the feeds a web page names in its head. */
export function findFeeds(html, base) {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const from = webAddress(page.querySelector('base[href]')?.getAttribute('href'), base) ?? base;
  return [...page.querySelectorAll('link[rel~="alternate"][href]')]
    .filter((l) => /^application\/(rss|atom)\+xml/i.test(l.type))
    .flatMap((l) => webAddress(l.getAttribute('href'), from) ?? []);
}

const USUAL = ['/feed', '/rss', '/rss.xml', '/feed.xml', '/atom.xml', '/index.xml'];

/** Addresses on the same site that could be a feed, for pages that don't name one: links first, then usual places. */
function guessFeeds(html, base) {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const site = originsOfSite(base).join();
  const links = [...page.querySelectorAll('a[href]')].flatMap((a) => webAddress(a.getAttribute('href'), base) ?? [])
    .filter((url) => /\b(rss|atom|feeds?)\b|\.(rss|rdf)$/i.test(url.replaceAll('_', ' ')) && originsOfSite(url).join() === site);
  return [...new Set([...links.slice(0, 4), ...USUAL.map((path) => new URL(path, base).href)])];
}

/** Names like "Blog - the best articles about everything" end at the dash. */
export const shortName = (title) => {
  const [first] = title.split(/\s+[-–—|·:]\s+/);
  return first.length >= 3 ? first.slice(0, 40) : title.slice(0, 40);
};

async function load(url) {
  let response;
  try {
    // no-cache still asks the server only whether anything is new
    response = await fetch(url, { credentials: 'omit', cache: 'no-cache', signal: AbortSignal.timeout(TIMEOUT) });
  } catch {
    throw new FeedError('feedUnreachable');
  }
  if (!response.ok) throw new FeedError(response.status === 404 || response.status === 410 ? 'feedGone' : 'feedUnreachable');
  const bytes = await response.arrayBuffer();
  const start = new TextDecoder('latin1').decode(bytes.slice(0, 200));
  const charset = response.headers.get('content-type')?.match(/charset="?([\w-]+)/i)?.[1]
    ?? start.match(/<\?xml[^>]+encoding=["']([\w-]+)/i)?.[1] ?? 'utf-8';
  let decoder;
  try {
    decoder = new TextDecoder(charset);
  } catch {
    decoder = new TextDecoder();
  }
  return { text: decoder.decode(bytes), url: response.url || url };
}

/**
 * Loads a feed, or the first feed of a web page. Returns { url, title, items }, or { needs: url } if the feed is on
 * another site that access is missing for.
 */
export async function discover(address) {
  const page = await load(address);
  const direct = parseFeed(page.text, page.url);
  if (direct) return { url: address, ...direct };
  const [url] = findFeeds(page.text, page.url);
  if (!url) {
    for (const guess of guessFeeds(page.text, page.url)) {
      const found = await load(guess).then((x) => parseFeed(x.text, x.url), () => null);
      if (found?.items.length) return { url: guess, ...found };
    }
    throw new FeedError('feedNone');
  }
  if (!await hasAccess([url])) return { needs: url };
  const loaded = await load(url);
  const feed = parseFeed(loaded.text, loaded.url);
  if (!feed) throw new FeedError('feedNone');
  return { url, ...feed };
}

/* ---------- Kept entries ---------- */

const read = async () => (await chrome.storage.local.get('feeds')).feeds ?? {};
const write = (fn) => navigator.locks.request('feeds', async () => {
  const kept = await read();
  fn(kept);
  const recent = Object.entries(kept).filter(([, feed]) => Date.now() - feed.at < FORGET);
  await chrome.storage.local.set({ feeds: Object.fromEntries(recent) });
});

export const keep = (url, { title, items }) => write((kept) => { kept[url] = { at: Date.now(), title, items }; });
export const readKept = read;

/** Loads all feeds older than maxAge. Returns { url: message key } for those that failed, which keep their entries. */
export async function refresh(urls, maxAge) {
  // The lock makes tabs wait for each other, the second one then finds everything fresh.
  return navigator.locks.request('feeds-refresh', async () => {
    const kept = await read();
    const due = urls.filter((url) => !(Math.abs(Date.now() - (kept[url]?.at ?? 0)) < maxAge));
    const errors = {};
    const loaded = {};
    await Promise.all(due.map(async (url) => {
      try {
        const page = await load(url);
        const feed = parseFeed(page.text, page.url);
        if (!feed) throw new FeedError('feedNone');
        loaded[url] = { at: Date.now(), ...feed };
      } catch (error) {
        errors[url] = error instanceof FeedError ? error.message : 'feedUnreachable';
      }
    }));
    if (Object.keys(loaded).length) await write((all) => Object.assign(all, loaded));
    return errors;
  });
}

/** Entries of several feeds, newest first. Those without a date come last, in the order of their feed. */
export function merge(feeds) {
  const seen = new Set();
  return feeds.flatMap(({ name, items }) => items.map((item) => ({ ...item, source: name })))
    .sort((a, b) => (b.date ?? -Infinity) - (a.date ?? -Infinity) || 0)
    .filter(({ link }) => !seen.has(link) && seen.add(link));
}
