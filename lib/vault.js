/*
 * Keeps the contents of widgets encrypted (AES-GCM, 256 bits) in chrome.storage.local:
 *   data:<widgetId>  { box: { iv, text }, by }   "by" marks the page that wrote it
 * Up to version 1.18 it was { value, by }. Such records can still be read and are encrypted by protect().
 *
 * Places, weather and feeds are encrypted the same way, see lib/store.js, lib/weather.js and lib/feeds.js.
 *
 * The key is in IndexedDB and can't be exported, not even by the extension. If it is lost, contents can't be read
 * anymore. They are never overwritten then, see setData().
 */
export const ME = crypto.randomUUID();
const storage = chrome.storage.local;
const PREFIX = 'data:';
const LATE = 'late:'; // in chrome.storage.session, which is never written to the disk
export const dataKey = (id) => PREFIX + id;

/** The content exists, but can't be decrypted. */
export class LockedError extends Error {
  constructor() { super(chrome.i18n.getMessage('dataLocked')); }
}

/* ---------- Key ---------- */

const settled = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function withDatabase(fn) {
  const opening = indexedDB.open('vault', 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore('keys');
  const db = await settled(opening);
  try {
    return await fn(db);
  } finally {
    db.close();
  }
}
const readKey = () => withDatabase((db) => settled(db.transaction('keys').objectStore('keys').get('data')));

let key = null;

async function getKey() {
  key ??= await readKey() ?? null;
  return key;
}

/** The key, a new one if there is none. The lock keeps two tabs from creating different ones. */
const getOrCreateKey = async () => await getKey() ?? navigator.locks.request('vault-key', async () => {
  if (await getKey()) return key;
  const created = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  await withDatabase((db) => new Promise((resolve, reject) => {
    const transaction = db.transaction('keys', 'readwrite', { durability: 'strict' });
    transaction.objectStore('keys').put(created, 'data');
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
  }));
  key = created;
  return key;
});

/* ---------- Records ---------- */

function toBase64(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
/** The widget id is part of the encryption, so a record can't be passed off as that of another widget. */
const cipher = (id, iv) => ({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(id) });

export async function seal(id, value, by = ME) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const text = new TextEncoder().encode(JSON.stringify(value));
  const box = await crypto.subtle.encrypt(cipher(id, iv), await getOrCreateKey(), text);
  return { box: { iv: toBase64(iv), text: toBase64(new Uint8Array(box)) }, by };
}

/** Content of a record, undefined if there is none. */
export async function open(id, record) {
  if (!record?.box) return record?.value;
  const existing = await getKey();
  if (!existing) throw new LockedError();
  let text;
  try {
    text = await crypto.subtle.decrypt(cipher(id, fromBase64(record.box.iv)), existing, fromBase64(record.box.text));
  } catch {
    throw new LockedError();
  }
  return JSON.parse(new TextDecoder().decode(text));
}

const read = async (id) => (await storage.get(dataKey(id)))[dataKey(id)];
/** Encrypting takes a moment. The lock keeps changes in the order they were made. */
const locked = (id, fn) => navigator.locks.request(`vault:${id}`, fn);

async function write(id, value, by) {
  await open(id, await read(id)); // throws rather than replacing something that can't be read
  await storage.set({ [dataKey(id)]: await seal(id, value, by) });
}

export async function getData(id) {
  await storeLate(id);
  return open(id, await read(id));
}
export const setData = (id, value) => locked(id, () => write(id, value, ME));

/* Works while a page closes, when there is no time left to encrypt: memory keeps the value until background.js or
   the next page stores it. */
export const setDataLate = (id, value) => chrome.storage.session.set({ [LATE + id]: value });

async function storeLate(id) {
  const name = LATE + id;
  if (!(name in await chrome.storage.session.get(name))) return;
  await locked(id, async () => {
    const waiting = await chrome.storage.session.get(name);
    if (!(name in waiting)) return;
    // Nothing to keep if the widget has been removed meanwhile
    const { board } = await storage.get('board');
    if (board?.widgets?.[id]) await write(id, waiting[name], 'late');
    await chrome.storage.session.remove(name);
  });
}

export async function storeAllLate() {
  for (const name of Object.keys(await chrome.storage.session.get(null))) {
    if (name.startsWith(LATE)) await storeLate(name.slice(LATE.length));
  }
}

/** The record as it is stored, to put it back later without having to read it. */
export const takeRecord = (id) => locked(id, async () => {
  const record = await read(id);
  await storage.remove(dataKey(id));
  return record;
});
export const putRecord = (id, record) => locked(id, () => storage.set({ [dataKey(id)]: { ...record, by: ME } }));
export const hasData = async (id) => await read(id) !== undefined;

/** Encrypted cache under a name of the storage. What can't be read counts as empty, it can be loaded again. */
export async function readCache(name) {
  try {
    return await open(name, (await storage.get(name))[name]) ?? {};
  } catch (error) {
    if (error instanceof LockedError) return {};
    throw error;
  }
}
export const writeCache = async (name, value) => storage.set({ [name]: await seal(name, value) });

/** Encrypts what earlier versions have stored. The old record is only replaced by one that can be read again. */
export async function protect() {
  const all = await storage.get(null);
  await storage.remove(['weather', 'feeds'].filter((name) => all[name] && !all[name].box)); // caches
  for (const name of Object.keys(all).filter((k) => k.startsWith(PREFIX) && !all[k]?.box)) {
    const id = name.slice(PREFIX.length);
    await locked(id, async () => {
      const record = await read(id);
      if (!record || record.box || record.value === undefined) return;
      const sealed = await seal(id, record.value);
      if (JSON.stringify(await open(id, sealed)) !== JSON.stringify(record.value)) throw new LockedError();
      await storage.set({ [name]: sealed });
    });
  }
}

/** Calls fn(id, value) with the latest content when another page has changed it. */
export function onForeignChange(isWatched, fn) {
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'local') return;
    for (const [name, { newValue }] of Object.entries(changes)) {
      const id = name.slice(PREFIX.length);
      if (!name.startsWith(PREFIX) || !newValue || newValue.by === ME || !isWatched(id)) continue;
      try {
        // Read again, as this page may have changed it while waiting.
        const record = await read(id);
        if (!record || record.by === ME) continue;
        const value = await open(id, record);
        if ((await read(id))?.by !== ME) fn(id, value);
      } catch (error) {
        if (!(error instanceof LockedError)) throw error;
      }
    }
  });
}
