const EDGE = 48; // px, the image is scaled down to this
const BINS = 24; // steps of the hue
const COLORED = 0.02; // chroma from which a pixel counts as colored
const FULL = 0.3; // share of the image from which its color counts in full
const CACHE = 'imageTone';

/** [a, b] in OKLab of an sRGB color given as 0 to 255. */
function toAB(...rgb) {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** Prevailing hue of pixels (RGBA) as a CSS color, '' if they are more or less gray. */
export function prevailingTone(pixels) {
  const bins = Array.from({ length: BINS }, () => ({ weight: 0, count: 0, a: 0, b: 0 }));
  for (let i = 0; i < pixels.length; i += 4) {
    const [a, b] = toAB(pixels[i], pixels[i + 1], pixels[i + 2]);
    const chroma = Math.hypot(a, b);
    if (chroma < COLORED) continue;
    const bin = bins[Math.floor((Math.atan2(b, a) / (2 * Math.PI) + 1) * BINS) % BINS];
    bin.weight += chroma;
    bin.count += 1;
    bin.a += a;
    bin.b += b;
  }
  // Together with its neighbours, so that a hue on the border of two bins isn't at a disadvantage.
  const groups = bins.map((_, i) => [-1, 0, 1].map((d) => bins[(i + d + BINS) % BINS]));
  const sum = (group, key) => group.reduce((n, bin) => n + bin[key], 0);
  const best = groups.reduce((x, y) => (sum(y, 'weight') > sum(x, 'weight') ? y : x));
  const count = sum(best, 'count');
  if (!count) return '';
  const [a, b] = [sum(best, 'a') / count, sum(best, 'b') / count];
  const chroma = Math.hypot(a, b) * Math.min(1, count / (pixels.length / 4) / FULL);
  if (chroma < COLORED / 2) return '';
  const hue = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
  return `oklch(0.6 ${chroma.toFixed(3)} ${hue.toFixed(1)})`;
}

/** Short text that tells images (data URLs) apart. */
export function imageKey(url) {
  const samples = Array.from({ length: 8 }, (_, i) => url.substr(Math.floor(url.length * (i + 0.5) / 8), 16));
  return [url.length, ...samples].join(':');
}

/** Prevailing tone of an image (data URL). The last result is remembered, new tabs then have it at once. */
export async function imageTone(url) {
  const key = imageKey(url);
  const known = JSON.parse(localStorage.getItem(CACHE) ?? 'null');
  if (known?.key === key) return known.tone;
  const bitmap = await createImageBitmap(await (await fetch(url)).blob(), { resizeWidth: EDGE, resizeHeight: EDGE, resizeQuality: 'medium' });
  const context = new OffscreenCanvas(EDGE, EDGE).getContext('2d');
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const tone = prevailingTone(context.getImageData(0, 0, EDGE, EDGE).data);
  localStorage.setItem(CACHE, JSON.stringify({ key, tone }));
  return tone;
}
