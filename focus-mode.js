import { h, t, iconButton } from './lib/dom.js';
import { softCopy } from './lib/blur.js';
import { guard } from './lib/ui.js';
import * as store from './lib/store.js';

/*
 * Shows one thing in the middle of the window while the board fades out and the background gets blurred. The widget it
 * comes from grows into it and shrinks back at the end, both with a view transition: the browser fades between two
 * pictures of the page, so nothing has to be drawn again and again.
 */
let current = null; // { close }

const page = document.documentElement;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Changes the page. The element from() turns into the one that to() returns afterwards. */
async function morph(from, to, change) {
  if (still() || document.hidden || !document.startViewTransition) {
    change();
    return;
  }
  const mark = (el, name) => { if (el) el.style.viewTransitionName = name; };
  const before = from();
  mark(before, 'stage');
  page.classList.add('changing-focus');
  let after;
  const transition = document.startViewTransition(() => {
    mark(before, '');
    change();
    after = to();
    mark(after, 'stage');
  });
  // It is skipped if the window changes meanwhile. The page is right in any case.
  transition.ready.catch(() => {});
  await transition.finished.catch(() => {});
  mark(after, '');
  page.classList.remove('changing-focus');
}

/**
 * source(): the widget it comes from, content: what to show, first: what gets the focus, onClose(): afterwards.
 * Returns a function that ends it, close(false) without an animation.
 */
export async function enterFocus({ source, label, content, first, onClose }) {
  if (current) return null;
  const mode = { close: () => {} };
  current = mode;
  const before = document.activeElement;
  const { background } = store.getState().settings;
  const image = background === 'image' ? await store.getBackgroundImage() : null;
  const soft = image ? await softCopy(image).catch(() => null) : null; // without it, the image stays sharp
  if (soft) await Object.assign(new Image(), { src: soft }).decode().catch(() => {}); // or it would be missing in the animation

  const leave = iconButton('shrink', t('focusLeave'), () => mode.close(), { class: 'icon-button focus-leave' });
  const card = h('section', { class: `widget focus-card ${source().classList.value.match(/type-\w+/)?.[0] ?? ''}`, 'aria-label': label }, content);
  const stage = h('div', { class: `focus-stage${soft ? ' blurred' : ''}` }, leave, card);
  if (soft) stage.style.setProperty('--focus', `url("${soft}")`);

  const rest = () => [document.querySelector('#toolbar'), document.querySelector('#board')];
  const show = (on) => {
    page.classList.toggle('focusing', on);
    rest().forEach((el) => { el.inert = on; });
    if (on) document.body.append(stage);
    else stage.remove();
  };
  const onKey = (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open], :popover-open')) return;
    event.preventDefault();
    mode.close();
  };

  mode.close = (animated = true) => {
    if (current !== mode) return;
    current = null;
    document.removeEventListener('keydown', onKey);
    const finish = () => {
      show(false);
      if (soft) URL.revokeObjectURL(soft);
      onClose?.();
    };
    if (!animated) {
      finish();
      return;
    }
    guard(async () => {
      await morph(() => card, source, finish);
      before?.focus({ preventScroll: true, focusVisible: false });
    });
  };
  document.addEventListener('keydown', onKey);
  await morph(source, () => card, () => { show(true); first.focus({ preventScroll: true, focusVisible: false }); });
  return mode.close;
}

/** Ends it at once, for example to show something else on the board. */
export const leaveFocus = () => current?.close(false);
