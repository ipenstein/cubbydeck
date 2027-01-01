/*
 * Starts Firefox with the extension and talks to it by its Marionette protocol, as Playwright can't load extensions there.
 * FIREFOX=/path/to/firefox chooses the browser.
 */
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

const BUILD = path.resolve(import.meta.dirname, '../../dist/firefox');
const ID = 'cubbydeck@ipenstein.github.io';
export const HOME = 'moz-extension://11111111-2222-4333-8444-555555555555';
export const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Sends commands and resolves with their answers. Messages look like "12:[0,1,...]", with the length in front. */
function connection(socket) {
  const waiting = new Map();
  let buffer = Buffer.alloc(0);
  let last = 0;
  socket.on('data', (data) => {
    buffer = Buffer.concat([buffer, data]);
    for (;;) {
      const colon = buffer.indexOf(':');
      if (colon < 0) return;
      const end = colon + 1 + Number(buffer.subarray(0, colon));
      if (buffer.length < end) return;
      const message = JSON.parse(buffer.subarray(colon + 1, end));
      buffer = buffer.subarray(end);
      if (!Array.isArray(message)) continue; // greeting
      const [, id, error, result] = message;
      const { resolve, reject } = waiting.get(id);
      waiting.delete(id);
      if (error) reject(new Error(`${error.error}: ${error.message}`));
      else resolve(result);
    }
  });
  return (name, params = {}) => new Promise((resolve, reject) => {
    last += 1;
    waiting.set(last, { resolve, reject });
    const text = JSON.stringify([0, last, name, params]);
    socket.write(`${Buffer.byteLength(text)}:${text}`);
  });
}

export async function start(prefs = {}) {
  if (!existsSync(BUILD)) throw new Error('Run "node store/build-firefox.mjs" first.');
  const dir = mkdtempSync(path.join(tmpdir(), 'cubbydeck-firefox-'));
  const profile = path.join(dir, 'profile');
  const extension = path.join(dir, 'extension');
  // Scripts from outside can't import modules of the page. The copy has a door for them: window.load().
  cpSync(BUILD, extension, { recursive: true });
  cpSync(path.join(import.meta.dirname, 'door.js'), path.join(extension, 'door.js'));
  const page = path.join(extension, 'newtab.html');
  writeFileSync(page, readFileSync(page, 'utf8').replace('</head>', '<script type="module" src="door.js"></script></head>'));

  const port = 20000 + Math.floor(Math.random() * 20000);
  const all = {
    'marionette.port': port,
    'extensions.webextensions.uuids': JSON.stringify({ [ID]: HOME.slice(16) }),
    'extensions.webextOptionalPermissionPrompts': false, // agrees at once, but still only after a real click
    'intl.accept_languages': 'de',
    'alerts.useSystemBackend': false,
    'browser.shell.checkDefaultBrowser': false,
    'browser.aboutwelcome.enabled': false,
    'datareporting.policy.dataSubmissionEnabled': false,
    'app.update.enabled': false,
    'media.cubeb.backend': 'null',
    'media.volume_scale': '0.0', // plays the sounds without being heard
    ...prefs,
  };
  mkdirSync(profile);
  writeFileSync(path.join(profile, 'user.js'), Object.entries(all).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n'));
  const browser = spawn(process.env.FIREFOX ?? 'firefox', ['--headless', '--marionette', '--profile', profile, '--no-remote'], {
    stdio: 'ignore',
    env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1', MOZ_HEADLESS_WIDTH: '1500', MOZ_HEADLESS_HEIGHT: '1000' },
  });
  let socket = null;
  for (let i = 0; i < 100 && !socket; i += 1) {
    await wait(200);
    socket = await new Promise((resolve) => {
      const s = net.connect(port, '127.0.0.1', () => resolve(s));
      s.on('error', () => resolve(null));
    });
  }
  if (!socket) throw new Error('Firefox did not start');
  const send = connection(socket);
  await send('WebDriver:NewSession', {});
  await send('WebDriver:SetTimeouts', { script: 30000 });
  await send('Addon:Install', { path: extension, temporary: true });

  const run = async (script) => {
    const { value } = await send('WebDriver:ExecuteAsyncScript', {
      script: `const done = arguments[arguments.length - 1]; (async () => { ${script} })().then((value) => done({ value }), (e) => done({ error: String(e) }));`,
      args: [], sandbox: null, newSandbox: true,
    });
    if (value.error) throw new Error(value.error);
    return value.value;
  };
  const mouse = (actions) => send('WebDriver:PerformActions', {
    actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions }],
  });
  const to = (x, y) => ({ type: 'pointerMove', x: Math.round(x), y: Math.round(y), duration: 60, origin: 'viewport' });
  const browserPage = {
    /** Runs a function in the page. */
    evaluate: (fn, ...args) => run(`return (${fn})(...${JSON.stringify(args)});`),
    /** Runs a script with the rights of the browser. */
    async system(script) {
      await send('Marionette:SetContext', { value: 'chrome' });
      try {
        return await run(script);
      } finally {
        await send('Marionette:SetContext', { value: 'content' });
      }
    },
    /** Opens a new tab like a user does, or an address, and goes on there. */
    async open(url = null) {
      const before = await send('WebDriver:GetWindowHandles');
      await browserPage.system(`const w = Services.wm.getMostRecentWindow('navigator:browser');
        const url = ${JSON.stringify(url)};
        if (url) w.gBrowser.selectedTab = w.gBrowser.addTrustedTab(url); else w.BrowserCommands.openTab();`);
      for (let i = 0; i < 50; i += 1) {
        const handle = (await send('WebDriver:GetWindowHandles')).find((x) => !before.includes(x));
        if (handle) {
          await send('WebDriver:SwitchToWindow', { handle, focus: true });
          await wait(1500);
          return;
        }
        await wait(100);
      }
      throw new Error('no new tab');
    },
    drag: async (points) => {
      const [[x, y], ...rest] = points;
      await mouse([to(x, y), { type: 'pointerDown', button: 0 }, ...rest.map(([a, b]) => to(a, b)), { type: 'pointerUp', button: 0 }]);
    },
    async click(selector, text = '') {
      const point = await browserPage.evaluate((s, t) => {
        const el = [...document.querySelectorAll(s)].find((x) => x.textContent.includes(t) && x.checkVisibility());
        if (!el) return null;
        el.scrollIntoView({ block: 'center' });
        const box = el.getBoundingClientRect();
        return [box.x + box.width / 2, box.y + box.height / 2];
      }, selector, text);
      if (!point) throw new Error(`nothing to click: ${selector} ${text}`);
      await mouse([to(...point), { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }]);
    },
    screenshot: async (file) => writeFileSync(file, Buffer.from((await send('WebDriver:TakeScreenshot', { full: false })).value, 'base64')),
    /** Allows optional permissions whose dialog a test doesn't cover. */
    grant: (permissions) => browserPage.system(`
      const { ExtensionPermissions } = ChromeUtils.importESModule('resource://gre/modules/ExtensionPermissions.sys.mjs');
      const { extension } = Cu.getGlobalForObject(Services).WebExtensionPolicy.getByID('${ID}');
      await ExtensionPermissions.add(extension.id, { permissions: ${JSON.stringify(permissions)}, origins: [], data_collection: [] }, extension);`),
    /** State of background.js: "running", "suspending" or "stopped". */
    background: () => browserPage.system(`return Cu.getGlobalForObject(Services).WebExtensionPolicy.getByID('${ID}').extension.backgroundState;`),
    /** Errors and warnings of the extension, its background included. */
    problems: () => browserPage.system(`
      const events = Cc['@mozilla.org/consoleAPI-storage;1'].getService(Ci.nsIConsoleAPIStorage).getEvents()
        .filter((e) => ['error', 'warn'].includes(e.level) && String(e.filename).startsWith('moz-extension:')).map((e) => e.arguments.map(String).join(' '));
      const errors = Services.console.getMessageArray().filter((m) => m instanceof Ci.nsIScriptError && m.sourceName.startsWith('moz-extension:')
        && !(m.flags & Ci.nsIScriptError.warningFlag)).map((m) => m.errorMessage + ' ' + m.sourceName + ':' + m.lineNumber);
      return [...events, ...errors];`),
    async close() {
      const gone = new Promise((resolve) => { browser.on('exit', resolve); });
      browser.kill();
      await gone;
      rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    },
  };
  return browserPage;
}
