import { chromium } from 'playwright';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

const EXTENSION = path.resolve(import.meta.dirname, '..');
export const ICON = path.join(EXTENSION, 'icons/128.png');

// Browser profile and files written by a test go to a temporary folder.
const workDir = mkdtempSync(path.join(tmpdir(), 'cubbydeck-test-'));
process.chdir(workDir);
process.on('exit', () => {
  process.chdir(tmpdir());
  rmSync(workDir, { recursive: true, force: true, maxRetries: 5 });
});

/** Copy of the extension that has its optional permissions from the start. */
function grantedCopy() {
  const copy = path.join(workDir, 'extension');
  cpSync(EXTENSION, copy, { recursive: true, filter: (file) => !/(^|[\\/])(tests|\.git)$/.test(path.relative(EXTENSION, file)) });
  const file = path.join(copy, 'manifest.json');
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  manifest.permissions.push(...manifest.optional_permissions);
  manifest.host_permissions = manifest.optional_host_permissions;
  delete manifest.optional_permissions;
  delete manifest.optional_host_permissions;
  writeFileSync(file, JSON.stringify(manifest));
  return copy;
}

/** Runs in the page: example bookmarks. */
async function createBookmarks() {
  await chrome.storage.local.clear();
  const add = async (parentId, items) => {
    for (const [title, url] of items) await chrome.bookmarks.create({ parentId, title, url });
  };
  const folder = async (parentId, title, items) => {
    const { id } = await chrome.bookmarks.create({ parentId, title });
    await add(id, items);
    return id;
  };
  await add('1', [
    ['GitHub', 'https://github.com/'],
    ['Extensions', 'chrome://extensions/'],
    ['Script', 'javascript:alert(1)'],
    ['Ein sehr langer Lesezeichentitel hier', 'https://example.org/x'],
  ]);
  const home = await folder('1', 'Home', [
    ['Router', 'http://127.0.0.1:8123/router'],
    ['NAS', 'http://127.0.0.1:8123/nas'],
  ]);
  await folder(home, 'Unterordner', [['Tief', 'http://127.0.0.1:8123/tief']]);
  await folder('1', 'Stream', [
    ['YouTube', 'https://youtube.com/'],
    ['Netflix', 'https://netflix.com/'],
  ]);
  await folder('1', 'Games', [['Minecraft', 'https://minecraft.net/']]);
}

/** Runs in the page: a fixed arrangement, so the tests don't depend on what new boards look like. */
async function arrangeBoard() {
  const { board } = await chrome.storage.local.get('board');
  const widgets = Object.values(board.widgets).filter((w) => w.type !== 'welcome');
  const type = (name) => widgets.find((w) => w.type === name).id;
  const ofFolder = new Map();
  for (const w of widgets.filter((x) => x.config.view === 'list')) ofFolder.set((await chrome.bookmarks.get(w.config.folderId))[0].title, w.id);
  const list = (title) => ofFolder.get(title);
  const bar = widgets.find((w) => w.config.view === 'tiles').id;
  board.widgets = Object.fromEntries(widgets.map((w) => [w.id, w]));
  board.widgets[type('notes')].header = true; // its buttons are always there then
  const [profile] = board.profiles;
  profile.layouts = {
    3: [
      [type('clock'), type('notes')],
      [type('search'), bar, list('Games')],
      [list('Home'), list('Stream')],
    ],
  };
  profile.base = 3;
  await chrome.storage.local.set({ board: { ...board, by: 'test' } });
}

/**
 * Starts a browser with the extension and opens the board.
 * seed: create example bookmarks. options.welcome: keep the arrangement of a new board.
 * options.grantOptional: the user has allowed the optional permissions, their dialog can't be clicked here.
 * options.extra: more browser arguments, all others go to Playwright.
 */
export async function start(name, seed = true, { welcome, grantOptional, extra = [], ...options } = {}) {
  const extension = grantOptional ? grantedCopy() : EXTENSION;
  const ctx = await chromium.launchPersistentContext(path.join(workDir, 'profile'), {
    channel: 'chromium',
    headless: true,
    locale: 'de-DE',
    viewport: { width: 1500, height: 900 },
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, '--lang=de', ...extra],
    env: { ...process.env, LANGUAGE: 'de' },
    ...options,
  });
  ctx.setDefaultTimeout(6000);
  const errors = [];
  ctx.on('page', (page) => {
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  });
  const p = await ctx.newPage();
  await p.goto('chrome://newtab/');
  await p.waitForSelector('#toolbar button:not([hidden])');
  const id = await p.evaluate(() => chrome.runtime.id);
  if (seed) {
    await p.evaluate(createBookmarks);
    await p.goto('chrome://newtab/');
    await p.waitForSelector('.widget');
    await p.waitForTimeout(400);
    if (!welcome) {
      await p.evaluate(arrangeBoard);
      await p.waitForTimeout(250);
    }
  }
  return { ctx, p, id, errors };
}

/** Decrypted contents of all widgets: { widgetId: value }. */
export const contents = (page) => page.evaluate(async () => {
  const { open } = await import(chrome.runtime.getURL('/lib/vault.js'));
  const all = Object.entries(await chrome.storage.local.get(null)).filter(([k]) => k.startsWith('data:'));
  return Object.fromEntries(await Promise.all(all.map(async ([k, record]) => [k.slice(5), await open(k.slice(5), record)])));
});

/** Clicks a button that exports the board and confirms the dialog, with a password if there is one. Resolves with the download. */
export async function exportWith(page, button, password) {
  await button.click();
  const dialog = page.getByRole('dialog', { name: 'Board exportieren' });
  await dialog.getByLabel('Mit Passwort schützen').setChecked(Boolean(password));
  if (password) {
    await dialog.getByLabel('Passwort', { exact: true }).fill(password);
    await dialog.getByLabel('Passwort wiederholen').fill(password);
  }
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Exportieren' }).click()]);
  await dialog.waitFor({ state: 'detached' });
  return download;
}

/** Switches the tab in the settings of the board. */
export const settingsTab = (page, name) => page.locator('dialog[open]').getByRole('tab', { name, exact: true }).click();

export function ok(condition, message, details = '') {
  console.log((condition ? 'ok   ' : 'FAIL ') + message, condition ? '' : details);
  if (!condition) process.exitCode = 1;
}

/** Runs a group of checks. An exception counts as a failure and doesn't stop the groups after it. */
export async function step(name, fn) {
  try {
    await fn();
  } catch (e) {
    ok(false, name, e.message.split('\n').slice(0, 14).join(' | '));
  }
}

/** Small web server as the target of links, null if the port is taken. */
export const server = () =>
  new Promise((resolve) => {
    const s = http.createServer((request, response) => {
      response.setHeader('content-type', 'text/html');
      response.end('<title>Testseite</title>');
    });
    s.on('error', () => resolve(null)).listen(8123, () => resolve(s));
  });

/** Widget titles per column, from the measured positions. A wide widget counts for its left column. */
export const colsOf = (p) =>
  p.evaluate(() => {
    const board = document.querySelector('#board');
    const count = Number(board.dataset.columns);
    const step = (board.clientWidth + 18) / count;
    const columns = Array.from({ length: count }, () => []);
    for (const w of [...board.children].sort((a, b) => a.offsetTop - b.offsetTop)) {
      columns[Math.round(w.offsetLeft / step)].push(w.querySelector('h2').textContent);
    }
    return columns;
  });

/** Number of pairs of widgets that overlap. */
export const overlaps = (p) =>
  p.evaluate(() => {
    const boxes = [...document.querySelectorAll('.widget')].map((el) => ({
      left: el.offsetLeft,
      top: el.offsetTop,
      right: el.offsetLeft + el.offsetWidth,
      bottom: el.offsetTop + el.offsetHeight,
    }));
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    return boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => hit(a, b))).length;
  });
