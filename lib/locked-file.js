import { fromBase64, toBase64 } from './base64.js';

/*
 * Backups protected with a password:
 *   { app, encrypted: 1, kdf: { name, hash, iterations, salt }, iv, text }
 * "text" is the usual backup, encrypted with AES-GCM (256 bits). The key is derived from the password with PBKDF2.
 * The password is not stored anywhere. Without it, the file can't be read by anyone.
 */
export const PASSWORD_LENGTH = 8;
const APP = 'cubbydeck';
const ITERATIONS = 600000;
const MAX_ITERATIONS = 10000000; // a prepared file must not keep the browser busy for minutes
const encode = (text) => new TextEncoder().encode(text);

async function deriveKey(password, { salt, iterations }) {
  // The same characters can be typed in different ways, for example on macOS.
  const base = await crypto.subtle.importKey('raw', encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(salt), iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

const cipher = (iv) => ({ name: 'AES-GCM', iv, additionalData: encode(`${APP}:1`) });

/** Text of a protected file with the given content. */
export async function lockText(content, password) {
  const kdf = { name: 'PBKDF2', hash: 'SHA-256', iterations: ITERATIONS, salt: toBase64(crypto.getRandomValues(new Uint8Array(16))) };
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const text = await crypto.subtle.encrypt(cipher(iv), await deriveKey(password, kdf), encode(content));
  return JSON.stringify({ app: APP, encrypted: 1, kdf, iv: toBase64(iv), text: toBase64(new Uint8Array(text)) });
}

/** The protected file in this text, null if it is something else. */
export function readLocked(text) {
  try {
    const file = JSON.parse(text);
    const { kdf } = file;
    const valid = file.app === APP && file.encrypted === 1 && kdf.name === 'PBKDF2' && kdf.hash === 'SHA-256'
      && Number.isInteger(kdf.iterations) && kdf.iterations > 0 && kdf.iterations <= MAX_ITERATIONS
      && [kdf.salt, file.iv, file.text].every((x) => typeof x === 'string');
    return valid ? file : null;
  } catch {
    return null;
  }
}

/** Content of a protected file, null if the password is wrong or the file is damaged. */
export async function unlock(file, password) {
  try {
    const key = await deriveKey(password, file.kdf);
    return new TextDecoder().decode(await crypto.subtle.decrypt(cipher(fromBase64(file.iv)), key, fromBase64(file.text)));
  } catch {
    return null;
  }
}
