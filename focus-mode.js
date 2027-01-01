import { h, t, iconButton } from './lib/dom.js';
import { softCopy } from './lib/blur.js';
import { isFirefox } from './lib/browser.js';
import { guard } from './lib/ui.js';
import * as store from './lib/store.js';

/*
 * Shows one thing in the middle of the window while the board fades out and the background gets blurred. What it comes
 * from grows into it and shrinks back at the end, both with a view transition: the browser fades between two pictures of
 * the page, so nothing has to be drawn again and again. Firefox is slow at that and gets a plainer animation.
 */
let current = null; // { close }

const page = document.documentElement;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** What morph() does without a view transition: the old fades out, the new fades in, and the other widgets move. */
async function fadeOver(before, change, glide) {
  const shown = () => (page.classList.contains('focusing') ? ['.focus-stage'] : ['#toolbar', '#board']).map((s) => document.querySelector(s));
  const fade = (elements, opacity, duration) => elements.filter(Boolean).map((el) => el.animate({ opacity }, { duration, easing: 'ease-out', fill: 'both' }));
  const finish = (animations) => Promise.allSettled(animations.map((a) => a.finished));
  const places = () => new Map([...document.querySelectorAll('#board > .widget')].map((el) => [el.dataset.id, [el, el.offsetLeft, el.offsetTop]]));

  const out = fade(glide ? [before] : shown(), [1, 0], 110);
  await finish(out);
  const old = glide ? places() : null;
  const running = [];
  try {
    const after = await change();
    if (glide) {
      for (const [id, [el, left, top]] of places()) {
        const [, x, y] = old.get(id) ?? [];
        if (x === undefined || (x === left && y === top)) continue;
        // Not with a transform, the background of the widgets would move along.
        running.push(el.animate({ left: [`${x}px`, `${left}px`], top: [`${y}px`, `${top}px`] }, { duration: 300, easing: 'cubic-bezier(.3, 0, .1, 1)' }));
      }
    }
    running.push(...fade(glide ? [after] : shown(), [0, 1], 240));
  } finally {
    out.forEach((a) => a.cancel());
  }
  await finish(running);
  running.forEach((a) => a.cancel());
}

/**
 * Changes the page. An element turns into the one that change() returns afterwards. glide: the widgets on the board move
 * to their new places, otherwise the board only fades.
 */
export async function morph(before, change, { glide = false } = {}) {
  if (still() || document.hidden) {
    await change();
    return;
  }
  if (isFirefox || !document.startViewTransition) {
    await fadeOver(before, change, glide);
    return;
  }
  const mark = (el, name) => { if (el) el.style.viewTransitionName = name; };
  const markWidgets = (on) => {
    if (glide) document.querySelectorAll('#board > .widget').forEach((el) => mark(el, on ? `widget-${el.dataset.id}` : ''));
  };
  markWidgets(true);
  mark(before, 'stage');
  let after;
  const transition = document.startViewTransition(async () => {
    markWidgets(false);
    mark(before, '');
    after = await change();
    markWidgets(true);
    mark(after, 'stage');
  });
  // The animation is skipped if the window changes meanwhile. The page is right in any case.
  transition.ready.catch(() => {});
  try {
    await transition.updateCallbackDone;
    await transition.finished;
  } finally {
    markWidgets(false);
    mark(after, '');
  }
}

/** Puts the focus on the first button that is there, without a ring around it. */
const focusOn = (...elements) => elements.find((el) => el?.isConnected)?.focus({ preventScroll: true, focusVisible: false });

/**
 * source(): the element it comes from, content: what to show, first: what gets the focus, onClose(): afterwards.
 * back(), minimize(): change the page when it ends or gets minimized, and return the element it then turns into.
 * Returns a function that ends it, close(false) without an animation.
 */
export async function enterFocus({ source, label, content, first, onClose, back = source, minimize }) {
  if (current) return null;
  const mode = { close: () => {} };
  current = mode;
  const before = document.activeElement;
  const { background } = store.getState().settings;
  const image = background === 'image' ? await store.getBackgroundImage() : null;
  const soft = image ? await softCopy(image).catch(() => null) : null; // without it, the image stays sharp
  if (soft) await Object.assign(new Image(), { src: soft }).decode().catch(() => {}); // or it would be missing in the animation

  const buttons = h('div', { class: 'focus-buttons' },
    iconButton('minus', t('minimize'), () => leaveTo(minimize)),
    iconButton('shrink', t('focusLeave'), () => mode.close()));
  const type = source().classList.value.match(/type-\w+/)?.[0] ?? '';
  const card = h('section', { class: `widget focus-card ${type}`, 'aria-label': label }, content);
  const stage = h('div', { class: `focus-stage${soft ? ' blurred' : ''}` }, buttons, card);
  if (soft) stage.style.setProperty('--focus', `url("${soft}")`);

  const show = (on) => {
    page.classList.toggle('focusing', on);
    for (const id of ['toolbar', 'board']) document.getElementById(id).inert = on;
    if (on) document.body.append(stage);
    else stage.remove();
  };
  const onKey = (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open], :popover-open')) return;
    event.preventDefault();
    mode.close();
  };
  const finish = () => {
    show(false);
    if (soft) URL.revokeObjectURL(soft);
    onClose?.();
  };
  const isOver = () => {
    if (current !== mode) return true;
    current = null;
    document.removeEventListener('keydown', onKey);
    return false;
  };

  const leaveTo = (change) => guard(async () => {
    if (isOver()) return;
    let target;
    await morph(card, async () => {
      try {
        target = await change();
      } finally {
        finish();
      }
      return target;
    });
    focusOn(before, target?.querySelector('.focus-target'));
  });
  mode.close = (animated = true) => {
    if (animated) leaveTo(back);
    else if (!isOver()) finish();
  };
  document.addEventListener('keydown', onKey);
  await morph(source(), () => {
    show(true);
    focusOn(first);
    return card;
  });
  return mode.close;
}

/** Ends it at once, for example to show something else on the board. */
export const leaveFocus = () => current?.close(false);
