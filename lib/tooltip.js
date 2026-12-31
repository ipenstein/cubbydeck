import { h } from './dom.js';

/*
 * data-tip="text"  always shows this text, e.g. on icon buttons
 * data-tip         shows the element's own text (or that of the .label inside), but only while it is cut off
 */
const DELAY = 120; // ms before the first tooltip
const WARM = 400; // ms in which the next one follows without delay
const SPACE = 8; // px to the element and to the window edges

const tip = h('div', { class: 'tooltip', role: 'tooltip', popover: 'manual' });
let current = null;
let timer;
let hiddenAt = 0;

function isCutOff(label) {
  // Measures the text itself: scrollWidth is rounded and misses titles that are cut off by a fraction.
  const range = document.createRange();
  range.selectNodeContents(label);
  return range.getBoundingClientRect().width > label.getBoundingClientRect().width + 0.1;
}

function hide() {
  clearTimeout(timer);
  if (!tip.matches(':popover-open')) return;
  tip.hidePopover();
  hiddenAt = performance.now();
}

function show(el) {
  const label = el.querySelector('.label') ?? el;
  if (!el.isConnected || !(el.dataset.tip || isCutOff(label))) return;
  const menu = document.querySelector('.menu:popover-open');
  if (menu && !menu.contains(el)) return; // it would lie on top of the menu
  tip.textContent = el.dataset.tip || label.textContent;
  tip.showPopover();

  const target = el.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = tip;
  const middle = target.left + target.width / 2;
  const maxLeft = document.documentElement.clientWidth - width - SPACE;
  const left = Math.max(SPACE, Math.min(middle - width / 2, maxLeft));
  const below = target.top - height - SPACE < 0;
  tip.classList.toggle('below', below);
  tip.style.left = `${left}px`;
  tip.style.top = `${below ? target.bottom + SPACE : target.top - height - SPACE}px`;
  // Keeps the arrow on the element, but out of the rounded corners.
  tip.style.setProperty('--arrow', `${Math.max(12, Math.min(middle - left, width - 12))}px`);
}

function enter(el, delay) {
  if (el === current) return;
  hide();
  current = el;
  if (el) timer = setTimeout(show, delay, el);
}

export function initTooltips() {
  document.body.append(tip);
  document.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'touch') return;
    enter(event.target.closest('[data-tip]'), performance.now() - hiddenAt < WARM ? 0 : DELAY);
  });
  document.documentElement.addEventListener('pointerleave', () => enter(null));
  document.addEventListener('focusin', (event) => {
    if (event.target.matches(':focus-visible')) enter(event.target.closest('[data-tip]'), 0);
  });
  document.addEventListener('focusout', () => enter(null));
  // After these it stays hidden until the pointer or the focus reaches another element.
  for (const type of ['pointerdown', 'keydown', 'scroll']) {
    document.addEventListener(type, hide, { capture: true, passive: true });
  }
}
