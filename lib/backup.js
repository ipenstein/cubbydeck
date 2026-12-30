import { getState, hasOwnContent } from './store.js';

/*
 * When the board was last exported, stored as "backup" (times in ms):
 *   since     beginning of the count: last export or import, or when this browser was first asked
 *   exported  last export or import, missing if there was none
 *   later     no reminder before this time
 *   protect   whether the last export had a password
 */
const DAY = 86400000;
const PAUSE = 7; // days until a postponed reminder comes back
const storage = chrome.storage.local;

const read = async () => (await storage.get('backup')).backup ?? null;

/** protect: whether the file has a password, left out after an import. */
export async function markSaved(protect) {
  const before = await read();
  await storage.set({ backup: { since: Date.now(), exported: Date.now(), protect: protect ?? before?.protect ?? false } });
}
export const wasProtected = async () => (await read())?.protect ?? false;
export const postpone = async () => storage.set({ backup: { ...await read(), later: Date.now() + PAUSE * DAY } });

/** Full days since the last export, null if there was none. */
export async function daysSinceExport() {
  const exported = (await read())?.exported;
  return exported ? Math.max(0, Math.floor((Date.now() - exported) / DAY)) : null;
}

/** Whether it is time to remind of a backup. Only if there is something that would be lost. */
export async function isBackupDue() {
  const { backupReminder: days } = getState().settings;
  const backup = await read();
  if (!backup) await storage.set({ backup: { since: Date.now() } });
  if (!days || !backup) return false;
  if (Date.now() - backup.since < days * DAY || Date.now() < (backup.later ?? 0)) return false;
  return hasOwnContent();
}

export function onBackupChanged(fn) {
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.backup) fn(); });
}
