import { h, t, icon } from './dom.js';
import { ACCENTS, swatchOf } from './accent.js';

/** A checkerboard for "no color" with a thin edge, as its light squares would get lost on a light background. */
export const NO_COLOR = 'radial-gradient(closest-side, transparent calc(100% - 1.5px), #8a8f8e calc(100% - 1px)), repeating-conic-gradient(#b4b9b8 0 25%, #fff 0 50%) 0 0 / 50% 50%';

const nameOf = (value) => t(`accent${value[0].toUpperCase()}${value.slice(1)}`);

/**
 * Button in the current color that opens a palette with the accent colors: { el, value }. label: what the color is for.
 * extra: a choice above the colors, { value, label, color }, its color is any CSS background. symbol: icon to show on the
 * button instead of the color. noneLabel: gray stands for no color at all and is called like this.
 */
export function colorPicker(label, selected, extra = null, symbol = null, noneLabel = null) {
  const group = `color-${crypto.randomUUID()}`;
  const button = h('button', { type: 'button', class: symbol ? 'icon-button' : 'color-button' }, symbol && icon(symbol));
  const colorOf = (value) => (value === extra?.value ? extra.color : noneLabel && value === 'gray' ? NO_COLOR : swatchOf(value));
  const wordOf = (value) => (value === extra?.value ? extra.label : noneLabel && value === 'gray' ? noneLabel : nameOf(value));
  const inputs = [...(extra ? [extra.value] : []), ...Object.keys(ACCENTS)].map((value) => {
    const input = h('input', { type: 'radio', name: group, value, 'aria-label': wordOf(value), ...(value !== extra?.value && { 'data-tip': wordOf(value) }) });
    input.style.setProperty('--color', colorOf(value));
    input.addEventListener('change', show);
    return input;
  });
  const chosen = () => inputs.find((x) => x.checked);
  function show() {
    const { value } = chosen();
    button.style.setProperty('--color', colorOf(value));
    button.setAttribute('aria-label', `${label}: ${wordOf(value)}`);
    button.dataset.tip = `${label}: ${wordOf(value)}`;
  }
  const set = (value) => {
    for (const input of inputs) input.checked = input.value === value;
    show();
  };
  const palette = h('div', { class: 'color-palette', popover: 'auto', role: 'radiogroup', 'aria-label': label },
    extra && h('label', {}, inputs[0], extra.label), extra ? inputs.slice(1) : inputs);
  // Arrow keys only try colors out, a click or Enter takes one.
  palette.addEventListener('click', (event) => { if (event.target.matches('input') && event.detail) palette.hidePopover(); });
  palette.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    palette.hidePopover();
  });
  palette.addEventListener('toggle', (event) => {
    if (event.newState !== 'open') return;
    const box = button.getBoundingClientRect();
    const below = box.bottom + 6 + palette.offsetHeight <= window.innerHeight - 8;
    palette.style.top = `${below ? box.bottom + 6 : Math.max(8, box.top - 6 - palette.offsetHeight)}px`;
    palette.style.left = `${Math.max(8, Math.min(box.left, document.documentElement.clientWidth - palette.offsetWidth - 8))}px`;
    palette.classList.add('placed');
    chosen().focus({ focusVisible: false });
  });
  palette.addEventListener('beforetoggle', () => palette.classList.remove('placed'));
  button.popoverTargetElement = palette;
  set(selected);
  return { el: h('span', { class: 'color-picker' }, button, palette), set, get value() { return chosen().value; } };
}
