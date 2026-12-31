import { prevailingTone } from './tone.js';

/*
 * Accent colors: [text on light, text on dark, buttons, text on buttons]. Hues from Radix Colors (MIT,
 * https://www.radix-ui.com/colors), some of them darker, so that text is readable on translucent widgets and on buttons
 * (checked in tests/accent.mjs).
 */
export const ACCENTS = {
  gray: ['#565656', '#b4b4b4', '#6e6e6e', '#ffffff'],
  bronze: ['#6b5047', '#d4b3a5', '#8c6f63', '#ffffff'],
  // Pale buttons with dark text in the dark scheme, a warm counterpart to blue and violet pictures
  apricot: ['#874424', '#e0a676', 'light-dark(#9a4f2a, #e0a676)', 'light-dark(#ffffff, #2a1a0e)'],
  amber: ['#804a00', '#ffca16', '#ffc53d', '#21201c'],
  orange: ['#983700', '#ffa057', '#c3530e', '#ffffff'],
  red: ['#a72125', '#ff9592', '#d14146', '#ffffff'],
  pink: ['#9e1f70', '#ff8dcc', '#c93c95', '#ffffff'],
  purple: ['#723ca0', '#d19dff', '#8e4ec6', '#ffffff'],
  violet: ['#5a47a5', '#baa7ff', '#6e56cf', '#ffffff'],
  iris: ['#4c49af', '#b1a9ff', '#5b5bd6', '#ffffff'],
  blue: ['#07579f', '#70b8ff', '#0076d4', '#ffffff'],
  cyan: ['#095f73', '#4ccce6', '#00809d', '#ffffff'],
  teal: ['#006255', '#0bd8b6', '#0c8476', '#ffffff'],
  green: ['#176342', '#3dd68c', '#258557', '#ffffff'],
};
/** An accent as a vivid area or dot, brighter in the dark scheme. */
export const swatchOf = (name) => {
  const [, dark, fill] = ACCENTS[name];
  return ['apricot', 'amber'].includes(name) ? fill : `light-dark(${fill}, color-mix(in oklab, ${fill} 55%, ${dark}))`;
};
// Without a hue to follow: the color of the default background
const DEFAULT = ['#12737a', '#63c3c6', '#12737a', '#ffffff'];

/** Tone of a single color, '' for grays, in the form of imageTone(). */
export function colorTone(color) {
  const context = new OffscreenCanvas(1, 1).getContext('2d');
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  return prevailingTone(context.getImageData(0, 0, 1, 1).data);
}

/** The four colors that are used automatically. */
function fromTone(tone, surface) {
  if (surface === 'paper') return ACCENTS.apricot; // goes with its warm colors, whatever the background
  const [, chroma, hue] = /^oklch\(\S+ (\S+) (\S+)\)$/.exec(tone) ?? [];
  if (!hue) return DEFAULT;
  const c = Math.min(Math.max(chroma * 1.4, 0.06), 0.13).toFixed(3);
  return [`oklch(0.42 ${c} ${hue})`, `oklch(0.82 ${(c * 0.8).toFixed(3)} ${hue})`, `oklch(0.5 ${c} ${hue})`, '#ffffff'];
}

/**
 * CSS variables of an accent. accent: 'auto' or a key of ACCENTS, tone: of the background, for 'auto', tint: color that
 * mica takes on, a key of ACCENTS or 'accent' for the same one.
 */
export function accentStyle(accent, tone, surface, tint) {
  const [light, dark, fill, on] = ACCENTS[accent] ?? fromTone(tone, surface);
  return { '--accent': `light-dark(${light}, ${dark})`, '--accent-fill': fill, '--on-accent': on, '--tint': ACCENTS[tint]?.[2] ?? fill };
}
