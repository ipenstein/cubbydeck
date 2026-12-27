import { h, t, checkbox } from '../lib/dom.js';
import { guard } from '../lib/ui.js';

const openTab = (url) => () => chrome.tabs.create({ url });

/** Texts are the messages welcome_<id> and welcome_<id>_text, **bold** marks names of buttons and settings. */
const TIPS = [
  { id: 'bookmarks', button: 'welcomeShortcut', action: openTab('chrome://extensions/shortcuts') },
  { id: 'arrange' },
  { id: 'footer' },
  { id: 'startup', button: 'welcomeStartup', action: openTab('chrome://settings/onStartup') },
  // Loaded on demand: settings.js depends on the list of widgets this module is part of.
  { id: 'backup', button: 'backupOpen', action: async () => (await import('../settings.js')).openBoardSettings('backup') },
];

const withBold = (text) => text.split('**').map((part, i) => (i % 2 ? h('strong', {}, part) : part));

export default {
  type: 'welcome',
  label: 'widgetWelcome',
  icon: 'info',
  color: 'green',
  header: true,
  scrollable: true,
  fields: [],
  async render({ body, data }) {
    const read = (value) => new Set(Array.isArray(value?.done) ? value.done : []);
    let done = read(await data.get());

    const paint = () => {
      const focused = body.contains(document.activeElement) ? document.activeElement.dataset.tipId : null;
      const allDone = TIPS.every(({ id }) => done.has(id));
      body.replaceChildren(
        h('p', { class: 'welcome-intro' }, t(allDone ? 'welcomeDone' : 'welcomeIntro')),
        h('ul', { class: 'welcome' }, TIPS.map(({ id, button, action }) => {
          const { input, el } = checkbox(t(`welcome_${id}`), done.has(id));
          input.dataset.tipId = id;
          input.addEventListener('change', () => {
            if (input.checked) done.add(id);
            else done.delete(id);
            guard(() => data.set({ done: [...done] }));
            paint();
          });
          return h('li', { class: done.has(id) ? 'done' : null }, el, !done.has(id) && h('div', { class: 'welcome-text' },
            h('p', {}, withBold(t(`welcome_${id}_text`))),
            button && h('button', { type: 'button', class: 'button small', onclick: () => guard(action) }, t(button))));
        })));
      if (focused) body.querySelector(`[data-tip-id="${focused}"]`)?.focus();
    };
    paint();
    return data.onChange((value) => { done = read(value); paint(); });
  },
};
