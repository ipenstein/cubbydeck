import { h, t, iconButton } from './dom.js';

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
export class FormError extends Error {}

/**
 * Modal form. onSubmit may throw to keep the dialog open and show the message.
 * Resolves true once submitted, false when dismissed.
 */
export function formDialog({ title, content, submit, onSubmit, extra }) {
  return new Promise((resolve) => {
    let done = false;
    const error = h('p', { class: 'form-error', role: 'alert' });
    const dialog = h('dialog', { 'aria-label': title });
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
        h('span', { class: 'spacer' }),
        h('button', { type: 'button', class: 'button', onclick: close }, t('cancel')),
        h('button', { type: 'submit', class: 'button primary' }, submit)));
    dialog.append(form);
    dialog.addEventListener('close', () => { dialog.remove(); resolve(done); });
    document.body.append(dialog);
    dialog.showModal();
    form.querySelector('.dialog-body input, .dialog-body select')?.focus();
  });
}
