import { h, t, icon, iconButton } from './dom.js';

const SLIDE_TIME = 220; // ms
const MAX_TOASTS = 5;
const toasts = []; // { el, time, hide }, oldest first
let stack;

const slideTime = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : SLIDE_TIME);

function getStack() {
  if (stack) return stack;
  // Pointing at any toast stops the time of all, so that nothing moves away before a click.
  const pause = () => toasts.forEach((x) => x.time.pause());
  stack = h('div', {
    class: 'toasts', role: 'status', 'aria-atomic': 'false',
    onpointerenter: pause, onfocusin: pause, onpointerleave: resume, onfocusout: () => setTimeout(resume),
  });
  document.body.append(stack);
  return stack;
}

const isHeld = () => stack.matches(':hover, :focus-within');

function resume() {
  if (!isHeld()) toasts.forEach((x) => x.time.play());
}

/** Changes the stack and lets the toasts that stay glide to their new place. */
function restack(change) {
  const before = toasts.map(({ el }) => [el, el.getBoundingClientRect().top]);
  change();
  for (const [el, top] of before) {
    if (el.inert) continue;
    el.getAnimations().filter((a) => a.id === 'glide').forEach((a) => a.cancel());
    const distance = top - el.getBoundingClientRect().top;
    if (distance) {
      el.animate({ transform: [`translateY(${distance}px)`, 'none'] }, { id: 'glide', duration: slideTime(), easing: 'ease-out' });
    }
  }
}

/**
 * Short message at the bottom, several are stacked with the newest at the bottom.
 * The background fills up while a message is shown.
 */
export function toast(message, action) {
  const bar = h('span', { class: 'toast-progress' });
  const el = h('div', { class: 'toast' }, bar, h('span', {}, message));

  const hide = () => {
    if (el.inert) return;
    restack(() => {
      // Leaves the stack at once and slides out behind the others.
      const { top, left, width } = el.getBoundingClientRect();
      el.inert = true;
      toasts.splice(toasts.findIndex((x) => x.el === el), 1);
      el.getAnimations().forEach((a) => a.cancel());
      Object.assign(el.style, { position: 'fixed', zIndex: -1, top: `${top}px`, left: `${left}px`, width: `${width}px` });
      el.animate({ translate: ['0 0', `0 ${window.innerHeight - top + 20}px`] }, { duration: slideTime(), easing: 'ease-in', fill: 'both' })
        .onfinish = () => el.remove();
    });
    setTimeout(resume);
  };

  if (action) {
    el.append(h('button', { type: 'button', onclick: () => { hide(); guard(action.run); } }, action.label));
  }
  restack(() => getStack().append(el));
  el.animate({ translate: ['0 calc(100% + 40px)', '0 0'] }, { duration: slideTime(), easing: 'ease-out', fill: 'backwards' });

  const time = bar.animate({ scale: ['0 1', '1 1'] }, { duration: action ? 8000 : 4000, fill: 'both' });
  time.onfinish = hide;
  toasts.push({ el, time, hide });
  if (isHeld()) time.pause();
  if (toasts.length > MAX_TOASTS) toasts[0].hide();
}

/** Runs an action and shows its error instead of failing silently. */
export async function guard(fn) {
  try {
    return await fn();
  } catch (error) {
    console.error(error);
    toast(t('failed', error.message));
  }
}

/** Error whose message is meant to be shown as is inside a form. */
/**
 * Tabs with panels: [[name, label, content], ...]. All panels take the same space, so nothing moves when switching.
 * Returns { el, show(name), focus() }.
 */
export function tabbed(panels, first) {
  const names = panels.map(([name]) => name);
  const list = h('div', { class: 'tabs', role: 'tablist' });
  const stack = h('div', { class: 'tab-panels' });
  const show = (name) => {
    [...list.children].forEach((tab, i) => {
      const active = names[i] === name;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      stack.children[i].classList.toggle('active', active);
    });
  };
  const focus = () => list.querySelector('[aria-selected="true"]').focus();
  for (const [name, label, content] of panels) {
    const id = `tab-${name}`;
    list.append(h('button', { type: 'button', role: 'tab', id, 'aria-controls': `${id}-panel`, onclick: () => show(name) }, label));
    stack.append(h('div', { role: 'tabpanel', id: `${id}-panel`, 'aria-labelledby': id }, content));
  }
  list.addEventListener('keydown', (event) => {
    const now = [...list.children].indexOf(document.activeElement);
    const next = { ArrowRight: now + 1, ArrowLeft: now - 1, Home: 0, End: names.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    show(names.at(next % names.length));
    focus();
  });
  show(names.includes(first) ? first : names[0]);
  return { el: h('div', { class: 'tabbed' }, list, stack), show, focus };
}

export class FormError extends Error {}

/**
 * Modal form. onSubmit may throw to keep the dialog open and show the message.
 * Resolves true once submitted, false when dismissed. cancel: false leaves out that button, if there is nothing to submit.
 */
export function formDialog({ title, content, submit, onSubmit, extra, note, className, cancel = true }) {
  return new Promise((resolve) => {
    let done = false;
    const error = h('p', { class: 'form-error', role: 'alert' });
    const dialog = h('dialog', { 'aria-label': title, class: className ?? null });
    const close = () => dialog.close();
    const form = h('form', { novalidate: true, onsubmit: async (event) => {
      event.preventDefault();
      if (form.dataset.busy) return;
      form.dataset.busy = '1';
      error.textContent = '';
      try {
        await onSubmit?.();
        done = true;
        close();
      } catch (e) {
        if (!(e instanceof FormError)) console.error(e);
        error.textContent = e instanceof FormError ? e.message : t('failed', e.message);
      } finally {
        delete form.dataset.busy;
      }
    } },
      h('header', {}, h('h2', {}, title), iconButton('close', t('close'), close)),
      h('div', { class: 'dialog-body' }, content, error),
      h('footer', {},
        extra && h('button', { type: 'button', class: 'button danger', onclick: () => { close(); guard(extra.run); } }, extra.label),
        note && h('small', {}, note),
        h('span', { class: 'spacer' }),
        cancel && h('button', { type: 'button', class: 'button', onclick: close }, t('cancel')),
        h('button', { type: 'submit', class: 'button primary' }, submit)));
    dialog.append(form);
    dialog.addEventListener('close', () => {
      dialog.inert = true; // while it fades out
      Promise.allSettled(dialog.getAnimations().map((a) => a.finished)).then(() => dialog.remove());
      resolve(done);
    });
    document.body.append(dialog);
    dialog.showModal();
    form.querySelector('.dialog-body input, .dialog-body select')?.focus();
  });
}

/** Arrow keys walk through the buttons of a menu, left and right switch between its columns. */
export function moveInMenu(event) {
  if (['ArrowLeft', 'ArrowRight'].includes(event.key)) {
    const from = document.activeElement;
    if (from.matches('input') || !from.closest('.widget-list, .menu-row')) return;
    const right = event.key === 'ArrowRight';
    const sameLine = [...from.parentElement.children].filter((el) => el.offsetTop === from.offsetTop && el.matches('button')
      && (right ? el.offsetLeft > from.offsetLeft : el.offsetLeft < from.offsetLeft));
    const beside = sameLine.at(right ? 0 : -1);
    if (!beside) return;
    event.preventDefault();
    beside.focus();
    return;
  }
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  // A row of buttons is a single stop: the one with the focus, the chosen one or the first
  const stopOf = (row) => [document.activeElement, row.querySelector('[aria-pressed="true"]')].find((el) => el?.closest('.menu-row') === row && el.matches('button'))
    ?? row.querySelector('button');
  const stops = [...event.currentTarget.querySelectorAll('button, input')].filter((el) => {
    const row = el.closest('.menu-row');
    return el.checkVisibility() && !el.disabled && (!row || !el.matches('button') || el === stopOf(row));
  });
  const from = stops.indexOf(document.activeElement);
  stops.at((from < 0 && step < 0 ? -1 : from + step) % stops.length).focus();
}

/**
 * Menu below a button or at the pointer. items: [[icon, label, action]]. attach() connects it with the button, also
 * with a new one, openAt() shows it for a contextmenu event with items of its own. null is a line between items, an
 * element is shown as it is.
 */
export function popupMenu(label, items = []) {
  let button;
  let point = null;
  const menu = h('div', { class: 'menu popup', popover: 'auto', onkeydown: moveInMenu, 'aria-label': label });
  const fill = (list) => menu.replaceChildren(...list.map((item) => {
    if (!item) return h('hr');
    if (item instanceof Element) return item;
    const [name, text, action] = item;
    return h('button', { type: 'button', onclick: () => {
      menu.hidePopover();
      guard(action);
    } }, icon(name), text);
  }));
  fill(items);
  menu.addEventListener('toggle', (event) => {
    if (event.newState !== 'open') return;
    const { clientWidth, clientHeight } = document.documentElement;
    const { offsetWidth: width, offsetHeight: height } = menu;
    const box = point ? new DOMRect(point.x, point.y) : button.getBoundingClientRect();
    const gap = point ? 0 : 6;
    const top = box.bottom + gap + height > clientHeight ? box.top - gap - height : box.bottom + gap;
    menu.style.top = `${Math.max(8, top)}px`;
    menu.style.left = `${Math.max(8, Math.min(point ? box.left : box.right - width, clientWidth - width - 8))}px`;
    menu.classList.add('placed');
    menu.querySelector('button').focus({ focusVisible: false });
  });
  menu.addEventListener('beforetoggle', () => menu.classList.remove('placed'));
  document.body.append(menu);
  return {
    attach(el) {
      button = el;
      el.popoverTargetElement = menu;
    },
    openAt(event, own) {
      event.preventDefault();
      point = { x: event.clientX, y: event.clientY };
      const show = () => { menu.hidePopover(); fill(own); menu.showPopover(); };
      // Linux and macOS open context menus while the button is still down. Its release would close the menu again.
      if (event.buttons) document.addEventListener('pointerup', () => setTimeout(show), { once: true });
      else show();
    },
    remove: () => menu.remove(),
  };
}
