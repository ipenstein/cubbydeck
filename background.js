import { showNotification } from './lib/browser.js';
import { storeAllLate } from './lib/vault.js';
import { startReminders } from './lib/reminders.js';
import { startTimers } from './lib/timers.js';
import { audibleSound, change, finish, onChange, read, reset, timeLeft } from './lib/pomodoro.js';

/*
 * Keeps the pomodoro timer going without an open tab: wakes up when a phase ends, rings, notifies, shows the
 * remaining minutes on the icon and has audio.html play the ambient sound. The state is in lib/pomodoro.js,
 * this file only reacts to its changes.
 */
chrome.storage.onChanged.addListener((changes, area) => {
  // A page has closed before it could encrypt its last change.
  if (area === 'session' && Object.values(changes).some((c) => c.newValue !== undefined)) storeAllLate();
});

startReminders();
startTimers(() => sendToAudio({ ring: 'timer' }));

const END = 'pomodoro-end';
const MINUTE = 'pomodoro-minute';
const t = (key, ...subs) => chrome.i18n.getMessage(key, subs.map(String));

async function showBadge(state) {
  const running = state.endsAt !== null;
  await chrome.action.setBadgeBackgroundColor({ color: state.phase === 'focus' ? '#b3372f' : '#3f7a35' });
  await chrome.action.setBadgeTextColor({ color: '#ffffff' });
  await chrome.action.setBadgeText({ text: running ? String(Math.ceil(timeLeft(state) / 60000)) : '' });
}

async function setAlarms(state) {
  await chrome.alarms.clear(END);
  await chrome.alarms.clear(MINUTE);
  if (state.endsAt === null) return;
  await chrome.alarms.create(END, { when: state.endsAt });
  // In step with the display, which changes at full minutes before the end.
  await chrome.alarms.create(MINUTE, { when: Date.now() + (timeLeft(state) % 60000) + 100, periodInMinutes: 1 });
}

let opening = null;
let awake = null;

/** Firefox: plays right here. Without any activity this page would be unloaded, and the sound would stop. */
async function playHere(message) {
  const { handle } = await import('./audio.js');
  handle(message);
  if (!('sound' in message)) return; // only a bell, the sound stays as it is
  clearInterval(awake);
  awake = message.sound ? setInterval(() => chrome.runtime.getPlatformInfo(), 10000) : null;
}

async function sendToAudio(message) {
  if (!chrome.offscreen) return playHere(message);
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (!contexts.length) {
    if (!message.sound && !message.ring) return;
    opening ??= chrome.offscreen.createDocument({
      url: 'audio.html', reasons: ['AUDIO_PLAYBACK'], justification: 'Ambient sound of the pomodoro timer and the bell of timers',
    }).finally(() => { opening = null; });
    await opening;
  }
  await chrome.runtime.sendMessage({ target: 'audio', ...message });
}

async function notify(state) {
  const over = state.finished.phase === 'focus' ? 'pomodoroFocusOver' : 'pomodoroBreakOver';
  const next = { focus: 'pomodoroNextFocus', short: 'pomodoroNextShort', long: 'pomodoroNextLong' }[state.phase];
  // Windows replaces a notification with the same id silently as long as the old one is in its notification
  // center. So each gets its own id, and the previous one is removed.
  for (const id of Object.keys(await chrome.notifications.getAll())) if (id.startsWith('pomodoro-')) await chrome.notifications.clear(id);
  await showNotification(`pomodoro-${state.finished.at}`, {
    silent: true, title: t(over), message: t(next, state.plan[state.phase]),
  });
}

const report = (error) => console.warn('Pomodoro:', error.message);

onChange((state, old) => {
  const ended = state.finished && state.finished.at !== old.finished?.at;
  const sound = audibleSound(state);
  if (state.endsAt !== old.endsAt) setAlarms(state).catch(report);
  if (state.endsAt !== old.endsAt || state.phase !== old.phase) showBadge(state).catch(report);
  if (ended || sound !== audibleSound(old) || state.volume !== old.volume) {
    sendToAudio({ sound, volume: state.volume, ring: ended ? state.finished.phase : null }).catch(report);
  }
  if (ended) notify(state).catch(report);
});

chrome.alarms.onAlarm.addListener(async ({ name }) => {
  if (name === END) await change((state) => finish(state));
  if (name === MINUTE) await showBadge(await read());
});

// Without a widget nobody could stop the timer or the sound.
chrome.storage.onChanged.addListener((changes, area) => {
  const board = area === 'local' && changes.board?.newValue;
  if (!board || Object.values(board.widgets ?? {}).some((w) => w.type === 'pomodoro')) return;
  change((state) => {
    reset(state);
    state.sound = null;
  });
});

// The events of calendars go with the last widget that shows them.
chrome.storage.onChanged.addListener(async (changes, area) => {
  const board = area === 'local' && changes.board?.newValue;
  if (!board || Object.values(board.widgets ?? {}).some((w) => w.type === 'calendar')) return;
  if ((await chrome.storage.local.get('calendars')).calendars) await chrome.storage.local.remove(['calendars', 'reminded']);
});

chrome.notifications.onClicked.addListener((id) => {
  if (!id.startsWith('pomodoro-')) return;
  chrome.notifications.clear(id);
  chrome.tabs.create({});
});

/** After a restart: no sound out of nowhere, and a phase that ended meanwhile doesn't ring anymore. */
async function restart() {
  const state = await change((s) => {
    s.sound = null;
    finish(s);
    if (s.finished) s.finished = null;
  });
  await setAlarms(state);
  await showBadge(state);
}
chrome.runtime.onStartup.addListener(restart);
chrome.runtime.onInstalled.addListener(restart);

/*
 * Quick search. An open board shows it, if it has the focus. A new tab doesn't at first, the address bar does, and a page
 * can't take the focus from there. Only a page opened by its own address gets it, so this one takes the place of the tab.
 */
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'quick-search') return;
  const board = tab && await chrome.runtime.sendMessage({ target: 'board', tab: tab.id }).catch(() => null); // no board is open
  if (board?.shown) return;
  await chrome.tabs.create({
    url: `newtab.html#search=${board?.profile ?? ''}`, ...(tab && { index: tab.index + 1, windowId: tab.windowId }),
  });
  if (board?.replaceable) await chrome.tabs.remove(tab.id);
});
