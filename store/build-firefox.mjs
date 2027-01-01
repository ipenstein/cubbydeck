/*
 * Makes the version for Firefox: same code, another manifest and a few other texts.
 *   node store/build-firefox.mjs      writes dist/firefox/, to be loaded on about:debugging, and dist/cubbydeck-firefox-<version>.zip
 */
import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'dist/firefox');
const SKIP = ['store', 'tests', 'dist', 'node_modules', 'README.md'];

rmSync(OUT, { recursive: true, force: true });
for (const name of readdirSync(ROOT)) {
  if (!name.startsWith('.') && !SKIP.includes(name)) cpSync(path.join(ROOT, name), path.join(OUT, name), { recursive: true });
}
const edit = (file, change) => {
  const target = path.join(OUT, file);
  const json = JSON.parse(readFileSync(target, 'utf8'));
  change(json);
  writeFileSync(target, JSON.stringify(json, null, 2));
};

edit('manifest.json', (m) => {
  delete m.minimum_chrome_version;
  // A page that unloads when idle instead of a service worker. It can play sound itself.
  m.background = { scripts: ['background.js'], type: 'module' };
  m.permissions = m.permissions.filter((p) => !['favicon', 'offscreen'].includes(p));
  m.browser_specific_settings = { gecko: {
    id: 'cubbydeck@ipenstein.github.io', strict_min_version: '140.0',
    data_collection_permissions: { required: ['none'], optional: ['locationInfo'] }, // the place for the weather
  } };
});

const TEXTS = {
  de: {
    welcome_startup_text: 'Wähle in den Firefox-Einstellungen unter **Startseite** für neue Tabs **CubbyDeck**. Beim Start zeigt Firefox zuerst eine eigene Seite.',
    parkingPermission: 'Um Tabs zu parken, braucht CubbyDeck Zugriff auf Titel und Adressen deiner offenen Tabs. Gespeichert wird nur, was du parkst, und nur auf diesem Rechner.',
  },
  en: {
    welcome_startup_text: 'In the Firefox settings under **Home**, choose **CubbyDeck** for new tabs. When it starts, Firefox shows a page of its own.',
    parkingPermission: 'To park tabs, CubbyDeck needs access to the titles and addresses of your open tabs. Only what you park is stored, and only on this computer.',
  },
};
for (const [language, texts] of Object.entries(TEXTS)) {
  edit(`_locales/${language}/messages.json`, (messages) => {
    for (const [key, message] of Object.entries(messages)) message.message = texts[key] ?? message.message.replaceAll('Chrome', 'Firefox');
  });
}

const { version } = JSON.parse(readFileSync(path.join(OUT, 'manifest.json'), 'utf8'));
const zip = path.join(ROOT, `dist/cubbydeck-firefox-${version}.zip`);
rmSync(zip, { force: true });
execFileSync('python3', ['-m', 'zipfile', '-c', zip, ...readdirSync(OUT)], { cwd: OUT });
console.log(`${OUT}\n${zip}`);
