import { h, t, icon } from '../lib/dom.js';
import { guard } from '../lib/ui.js';
import { isFirefox } from '../lib/browser.js';

const openTab = (url) => () => chrome.tabs.create({ url });
const openShortcuts = () => (isFirefox ? chrome.commands.openShortcutSettings() : openTab('chrome://extensions/shortcuts')());

/** Texts are the messages welcome_<id> and welcome_<id>_text, **bold** marks names of buttons and settings. */
const TIPS = [
  { id: 'bookmarks', button: 'welcomeShortcut', action: openShortcuts },
  { id: 'arrange' },
  { id: 'search', button: 'welcomeShortcut', action: openShortcuts },
  ...(isFirefox ? [] : [{ id: 'footer' }]),
  { id: 'startup', ...(!isFirefox && { button: 'welcomeStartup', action: openTab('chrome://settings/onStartup') }) },
  // Loaded on demand: settings.js depends on the list of widgets this module is part of.
  { id: 'backup', button: 'backupOpen', action: async () => (await import('../settings.js')).openBoardSettings('backup') },
];

const withBold = (text) => text.split('**').map((part, i) => (i % 2 ? h('strong', {}, part) : part));

export default {
  type: 'welcome',
  label: 'widgetWelcome',
  icon: 'info',
  header: true,
  scrollable: true,
  fields: [],
  async render({ body, data }) {
    const read = (value) => new Set(Array.isArray(value?.done) ? value.done : []);
    let done = read(await data.get());
    const next = (from = 0) => [...TIPS.slice(from), ...TIPS.slice(0, from)].find(({ id }) => !done.has(id))?.id ?? null;
    let open = next(); // id of the tip whose text is shown

    const intro = h('p', { class: 'welcome-intro' });
    const items = TIPS.map(({ id, button, action }, index) => {
      const title = t(`welcome_${id}`);
      const input = h('input', { type: 'checkbox', 'aria-label': title });
      const head = h('button', { type: 'button', class: 'welcome-head', onclick: () => {
        open = open === id ? null : id;
        paint();
      } }, h('span', {}, title), icon('chevron'));
      const text = h('div', { class: 'welcome-text' }, h('div', {},
        h('p', {}, withBold(t(`welcome_${id}_text`))),
        button && h('button', { type: 'button', class: 'button small', onclick: () => guard(action) }, t(button))));
      input.addEventListener('change', () => {
        if (input.checked) {
          done.add(id);
          if (open === id || open === null) open = next(index);
        } else {
          done.delete(id);
          open = id;
        }
        guard(() => data.set({ done: [...done] }));
        paint();
      });
      return { id, input, head, text, el: h('li', {}, h('div', { class: 'welcome-row' }, h('label', { class: 'welcome-check' }, input), head), text) };
    });
    // Only changes states, so that opening and closing can be animated.
    const paint = () => {
      intro.textContent = t(next() ? 'welcomeIntro' : 'welcomeDone');
      for (const { id, input, head, text, el } of items) {
        input.checked = done.has(id);
        el.classList.toggle('done', done.has(id));
        el.classList.toggle('open', open === id);
        head.setAttribute('aria-expanded', open === id);
        text.inert = open !== id;
      }
    };
    paint();
    body.replaceChildren(intro, h('ul', { class: 'welcome' }, items.map(({ el }) => el)));
    return data.onChange((value) => {
      done = read(value);
      if (done.has(open)) open = next();
      paint();
    });
  },
};
