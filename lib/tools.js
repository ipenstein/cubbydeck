/* Conversions of the tools widget, without any UI. */

/* ---------- JSON ---------- */

/** Position of a syntax error: { line, column }, or null if the text is valid. */
export function jsonError(text) {
  try {
    JSON.parse(text);
    return null;
  } catch (error) {
    const position = Number(error.message.match(/position (\d+)/)?.[1] ?? text.trimEnd().length);
    const before = text.slice(0, position).split('\n');
    return { line: before.length, column: before.at(-1).length + 1 };
  }
}

/**
 * Indents valid JSON, or puts it on one line if indent is empty. Works on the text itself: parsing and
 * writing it again would change long numbers and drop repeated keys.
 */
export function formatJson(text, indent = '  ') {
  const tokens = text.match(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g) ?? [];
  let depth = 0;
  let out = '';
  const newline = () => { if (indent) out += `\n${indent.repeat(depth)}`; };
  tokens.forEach((token, i) => {
    const empty = tokens[i + 1] === '}' || tokens[i + 1] === ']';
    if (token === '{' || token === '[') {
      out += token;
      depth++;
      if (!empty) newline();
    } else if (token === '}' || token === ']') {
      depth--;
      if (tokens[i - 1] !== '{' && tokens[i - 1] !== '[') newline();
      out += token;
    } else if (token === ',') {
      out += token;
      newline();
    } else if (token === ':') {
      out += indent ? ': ' : ':';
    } else {
      out += token;
    }
  });
  return out;
}

/* ---------- Base64 ---------- */

export function encodeBase64(text) {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Text of a Base64 string, also in the URL-safe form and without padding. Throws if it isn't text. */
export function decodeBase64(base64) {
  const clean = base64.replace(/\s/g, '').replaceAll('-', '+').replaceAll('_', '/').replace(/=+$/, '');
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Uint8Array.from(atob(clean), (c) => c.charCodeAt(0)));
}

/* ---------- Colors, as [r, g, b] from 0 to 255 ---------- */

const hex2 = (n) => Math.round(n).toString(16).padStart(2, '0');
export const toHex = (rgb) => `#${rgb.map(hex2).join('')}`;
export const toRgb = (rgb) => `rgb(${rgb.map(Math.round).join(' ')})`;
const short = (n, digits) => Number(n.toFixed(digits));

export function toHsl(rgb) {
  const [r, g, b] = rgb.map((x) => x / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return `hsl(${short(h * 60, 0) % 360} ${short(s * 100, 0)}% ${short(l * 100, 0)}%)`;
}

const linear = (x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4);

export function toOklch(rgb) {
  const [r, g, b] = rgb.map(linear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  const chroma = Math.hypot(a, bb);
  const hue = chroma < 0.0005 ? 0 : ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360;
  return `oklch(${short((0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s) * 100, 1)}% ${short(chroma, 3)} ${short(hue, 1)})`;
}

/** Contrast ratio of two colors as defined by WCAG. */
export function contrast(one, two) {
  const [a, b] = [one, two].map(([r, g, bl]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(bl));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * Closest color that reaches a contrast to another one, made darker or lighter. null if there is none.
 * keepSide: a color that is the lighter one of both stays the lighter one, and the other way round.
 */
export function reachContrast(color, background, wanted, keepSide = false) {
  if (contrast(color, background) >= wanted) return color;
  const white = [255, 255, 255];
  const lighter = contrast(color, [0, 0, 0]) >= contrast(background, [0, 0, 0]);
  const ends = keepSide ? [lighter ? white : [0, 0, 0]] : [[0, 0, 0], white];
  const candidates = ends.flatMap((end) => {
    const mix = (share) => color.map((x, i) => Math.round(x + (end[i] - x) * share));
    // In small steps, as the contrast first drops when the mixture passes the background.
    for (let step = 1; step <= 200; step++) {
      if (contrast(mix(step / 200), background) >= wanted) return [{ share: step / 200, rgb: mix(step / 200) }];
    }
    return [];
  });
  return candidates.sort((a, b) => a.share - b.share)[0]?.rgb ?? null;
}

/* ---------- Time ---------- */

/** Reads a Unix timestamp (s, ms or µs) or a date. Returns { date, unit }, unit being null for dates; null if unreadable. */
export function parseTime(text) {
  const value = text.trim();
  if (/^-?\d+(\.\d+)?$/.test(value)) {
    const digits = value.replace(/^-|\..*$/g, '').length;
    const [unit, factor] = digits <= 11 ? ['s', 1000] : digits <= 14 ? ['ms', 1] : ['µs', 0.001];
    const date = new Date(Math.round(Number(value) * factor));
    return Number.isNaN(date.getTime()) ? null : { date, unit };
  }
  const german = value.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (german) {
    const [day, month, year, hour = 0, minute = 0, second = 0] = german.slice(1).map((x) => (x === undefined ? undefined : Number(x)));
    const date = new Date(year, month - 1, day, hour, minute, second);
    // The constructor turns a 31st of February into a day in March.
    return date.getMonth() === month - 1 && date.getDate() === day && hour < 24 && minute < 60 ? { date, unit: null } : null;
  }
  // Only a day: midnight here, not in Greenwich as the specification has it
  const date = new Date(/^\d{4}-\d\d-\d\d$/.test(value) ? `${value}T00:00` : value);
  return !value || Number.isNaN(date.getTime()) ? null : { date, unit: null };
}

/** Largest fitting unit of the distance between two times, for Intl.RelativeTimeFormat. */
export function distance(ms) {
  const units = [['year', 31557600], ['month', 2629800], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]];
  const seconds = ms / 1000;
  const [unit, size] = units.find(([, s]) => Math.abs(seconds) >= s) ?? units.at(-1);
  return [Math.round(seconds / size), unit];
}

/* ---------- URL ---------- */

const TRACKING = /^(utm_.+|gclid|gclsrc|gbraid|wbraid|dclid|fbclid|msclkid|ttclid|twclid|li_fat_id|yclid|mc_eid|mc_cid|_gl|_hsenc|_hsmi|igshid|srsltid)$/i;

/**
 * Takes an address or only its query apart. Returns { url, params, clean }: url is null for a query, params are
 * decoded pairs, clean is the address without tracking parameters or null if there are none. null if unreadable.
 */
export function parseUrl(text) {
  const value = text.trim();
  if (!value || /\s/.test(value)) return null;
  if (/^\?|^[^/?#:]+=[^?]*$/.test(value)) return { url: null, params: [...new URLSearchParams(value)], clean: null };
  const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(value) && !/^[^/:]+:\d+([/?#]|$)/.test(value);
  if (!hasScheme && !/^(localhost|[^/?#]+\.[^/?#]+|[^/?#:]+:\d+)([/?#:]|$)/.test(value)) return null;
  const address = hasScheme ? value : `https://${value.replace(/^\/\//, '')}`;
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  // Cuts the parameters out of the text, as URLSearchParams would write all others in its own way.
  const rest = url.search.slice(1).split('&').filter((pair) => {
    const [name] = [...new URLSearchParams(pair).keys()];
    return name === undefined || !TRACKING.test(name);
  }).join('&');
  const clean = rest === url.search.slice(1) ? null : `${url.href.slice(0, url.href.indexOf('?'))}${rest && `?${rest}`}${url.hash}`;
  return { url, params: [...url.searchParams], clean };
}

/* ---------- Sizes ---------- */

/** Reads a number with comma or point, NaN if it is none. */
export const parseNumber = (text) => (/^\s*-?(\d+([.,]\d*)?|[.,]\d+)\s*$/.test(text) ? Number(text.replace(',', '.')) : NaN);
export const trim = (n) => String(Number(n.toFixed(4)) || 0);

/** clamp() for a size in px that grows evenly between two window widths. null if the widths are the same. */
export function fluidSize({ from, to, minWidth, maxWidth, base }) {
  if (minWidth === maxWidth) return null;
  const slope = (to - from) / (maxWidth - minWidth);
  const start = from - slope * minWidth;
  const rem = (px) => `${trim(px / base)}rem`;
  // The smaller value has to come first, also if the size shrinks.
  return `clamp(${rem(Math.min(from, to))}, ${rem(start)} + ${trim(slope * 100)}vw, ${rem(Math.max(from, to))})`.replace('+ -', '- ');
}

/* ---------- Random values ---------- */

const CHARACTERS = { lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', symbols: '!#$%&*+-=?@_' };
const SIMILAR = /[Il1O0]/g;

/** Random whole number below max (at most 256), all equally likely. */
function randomBelow(max) {
  const limit = 256 - (256 % max); // bytes above would favor the first numbers
  const byte = new Uint8Array(1);
  do crypto.getRandomValues(byte); while (byte[0] >= limit);
  return byte[0] % max;
}

/** Random password with at least one character of each wanted kind, and its strength in bits. */
export function password({ length, upper = true, digits = true, symbols = true, unambiguous = false }) {
  const sets = [CHARACTERS.lower, upper && CHARACTERS.upper, digits && CHARACTERS.digits, symbols && CHARACTERS.symbols]
    .filter(Boolean).map((set) => (unambiguous ? set.replace(SIMILAR, '') : set));
  const all = sets.join('');
  let text;
  // Starting over keeps all allowed passwords equally likely, putting in missing characters wouldn't.
  do text = Array.from({ length }, () => all[randomBelow(all.length)]).join('');
  while (!sets.every((set) => [...set].some((c) => text.includes(c))));
  return { text, bits: Math.floor(length * Math.log2(all.length)) };
}

/** UUID that starts with the time, so that later ones sort behind earlier ones. */
export function uuid7(now = Date.now()) {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  for (let i = 0; i < 6; i++) bytes[i] = Math.floor(now / 256 ** (5 - i)) % 256;
  bytes[6] = 0x70 | (bytes[6] & 0x0f);
  bytes[8] = 0x80 | (bytes[8] & 0x3f);
  return [...bytes].map(hex2).join('').replace(/(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}

/* ---------- JWT ---------- */

/**
 * Reads a JSON Web Token without checking its signature. Returns { header, payload, claims }: the first two as
 * formatted JSON, claims as an object. Returns { encrypted: true } for an encrypted token, null if it is none.
 */
export function parseJwt(text) {
  const parts = text.trim().replace(/^(authorization:\s*)?bearer\s+/i, '').replace(/\s/g, '').split('.');
  if (parts.length !== 3 && parts.length !== 5) return null;
  try {
    const read = (part) => {
      const json = decodeBase64(part);
      const value = JSON.parse(json);
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('no object');
      return { json: formatJson(json), value };
    };
    const header = read(parts[0]);
    if (parts.length === 5) return { encrypted: true };
    const payload = read(parts[1]);
    return { header: header.json, payload: payload.json, claims: payload.value };
  } catch {
    return null;
  }
}

/** Date of a time in a token (seconds since 1970), null if it is missing or no time. */
export function claimDate(value) {
  const date = new Date(typeof value === 'number' ? value * 1000 : NaN);
  return Number.isNaN(date.getTime()) ? null : date;
}
