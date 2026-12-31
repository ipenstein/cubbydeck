import { imageKey } from './tone.js';

const WIDTH = 192; // px, a blurred image needs no more
const MARGIN = 32; // px around it, so that the edges don't fade out
const FILTER = 'blur(8px)'; // 8 px here are about 64 px in the window
const BRIGHTEST = 0.07; // luminance up to which light text is easy to read
const CACHE = 'blurredCopies';
const KEPT = 4; // profiles can have images of their own

const toLinear = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const fromLinear = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Darkens the pixels that are too bright for light text, and keeps their hue. */
function limitBrightness({ data }) {
  for (let i = 0; i < data.length; i += 4) {
    const rgb = [data[i], data[i + 1], data[i + 2]].map(toLinear);
    const factor = BRIGHTEST / luminance(rgb);
    if (factor < 1) rgb.forEach((v, c) => { data[i + c] = fromLinear(v * factor); });
  }
}

/**
 * Small blurred copies of an image (data URL), which translucent widgets show behind their content: { light, dark } for
 * the two color schemes. Blurring what is behind them with backdrop-filter looks the same, but is slow on weak graphics
 * hardware, as it happens again in every frame.
 */
export async function blurredCopies(url) {
  const key = imageKey(url);
  const known = JSON.parse(localStorage.getItem(CACHE) ?? '[]');
  const hit = known.find((x) => x.key === key);
  if (hit) return hit;
  const bitmap = await createImageBitmap(await (await fetch(url)).blob(), { resizeWidth: WIDTH, resizeQuality: 'medium' });
  const { width, height } = bitmap;
  const sharp = new OffscreenCanvas(width + 2 * MARGIN, height + 2 * MARGIN);
  const context = sharp.getContext('2d');
  context.drawImage(bitmap, 0, 0, sharp.width, sharp.height); // roughly continues the image beyond its edges
  context.drawImage(bitmap, MARGIN, MARGIN);
  bitmap.close();
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const target = canvas.getContext('2d', { willReadFrequently: true });
  target.filter = FILTER;
  target.drawImage(sharp, -MARGIN, -MARGIN);
  // Not as JPEG, its blocks would show when the copy is enlarged.
  const light = canvas.toDataURL('image/png');
  const pixels = target.getImageData(0, 0, width, height);
  limitBrightness(pixels);
  target.putImageData(pixels, 0, 0);
  const copies = { key, light, dark: canvas.toDataURL('image/png') };
  localStorage.setItem(CACHE, JSON.stringify([copies, ...known].slice(0, KEPT)));
  return copies;
}

const SOFT_WIDTH = 960; // px, enough for a blur that leaves the subject to be recognized
const SOFTNESS = 0.0055; // of the width, about 10 px on a window of 1920

/** Address of a slightly blurred copy, for the background of the focus mode. To be revoked after use. */
export async function softCopy(image) {
  const bitmap = await createImageBitmap(await (await fetch(image)).blob(), { resizeWidth: SOFT_WIDTH, resizeQuality: 'medium' });
  const { width, height } = bitmap;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  context.drawImage(bitmap, 0, 0); // stays visible where the blur fades out at the edges
  context.filter = `blur(${width * SOFTNESS}px)`;
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return URL.createObjectURL(await canvas.convertToBlob({ type: 'image/webp', quality: 0.9 }));
}

/** How much black (0 to 1) a page color needs over it, so that light text is easy to read there. */
export function shadeFor(color, gradient) {
  const context = new OffscreenCanvas(1, 1).getContext('2d');
  context.fillStyle = color;
  if (gradient) context.fillStyle = `oklch(from ${color} calc(l + .1) c h)`; // its brightest patch, see .mesh
  context.fillRect(0, 0, 1, 1);
  const rgb = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
  let shade = 0;
  while (luminance(rgb.map((v) => toLinear(v * (1 - shade)))) > BRIGHTEST) shade += 0.01;
  return Math.round(shade * 100) / 100;
}
