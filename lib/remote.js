/* Loads feeds and calendars from other websites, after asking for access to them. */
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

/* ---------- Loading ---------- */

export async function load(url) {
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
