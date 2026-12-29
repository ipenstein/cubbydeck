import { imageKey } from './tone.js';

const WIDTH = 192; // px, a blurred image needs no more
const MARGIN = 24; // px around it, so that the edges don't fade out
const FILTER = 'blur(5px) saturate(150%)'; // 5 px here are about 40 px in the window
const CACHE = 'blurredImages';
const KEPT = 4; // profiles can have images of their own

/**
 * Small blurred copy of an image (data URL), which translucent widgets show behind their content. Blurring what is behind them with
 * backdrop-filter looks the same, but is slow on weak graphics hardware, as it happens again in every frame.
 */
export async function blurredImage(url) {
  const key = imageKey(url);
  const known = JSON.parse(localStorage.getItem(CACHE) ?? '[]');
  const hit = known.find((x) => x.key === key);
  if (hit) return hit.url;
  const bitmap = await createImageBitmap(await (await fetch(url)).blob(), { resizeWidth: WIDTH, resizeQuality: 'medium' });
  const { width, height } = bitmap;
  const sharp = new OffscreenCanvas(width + 2 * MARGIN, height + 2 * MARGIN);
  const context = sharp.getContext('2d');
  context.drawImage(bitmap, 0, 0, sharp.width, sharp.height); // roughly continues the image beyond its edges
  context.drawImage(bitmap, MARGIN, MARGIN);
  bitmap.close();
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const target = canvas.getContext('2d');
  target.filter = FILTER;
  target.drawImage(sharp, -MARGIN, -MARGIN);
  const blurred = canvas.toDataURL('image/jpeg', 0.9);
  localStorage.setItem(CACHE, JSON.stringify([{ key, url: blurred }, ...known].slice(0, KEPT)));
  return blurred;
}
