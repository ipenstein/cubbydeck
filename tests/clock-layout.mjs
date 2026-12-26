import { start, ok, step, overlaps } from './helpers.mjs';
import { readFileSync, existsSync } from 'fs';
const { ctx, p, errors } = await start('t');
const J = JSON.stringify;
const C = p.locator('.type-clock');
const F = '/mnt/c/Windows/Fonts/segoeui.ttf';
await ctx.route(/open-meteo\.com\/v1/, (r) =>
  r.fulfill({
    json: {
      current: { temperature_2m: 11, weather_code: 1, is_day: 1 },
      daily: { temperature_2m_max: [11], temperature_2m_min: [-6], precipitation_probability_max: [100] },
    },
    headers: { 'access-control-allow-origin': '*' },
  }),
);
const set = async (name, seconds) => {
  await p.evaluate(
    async ([name, seconds]) => {
      const { board: b } = await chrome.storage.local.get('board');
      const c = Object.values(b.widgets).find((w) => w.type === 'clock');
      c.config = { date: true, seconds, place: { name, lat: 50, lon: 9 } };
      b.settings.columns = 1;
      await chrome.storage.local.set({ board: { ...b, by: 'x' } });
    },
    [name, seconds],
  );
  await p.reload();
  if (existsSync(F))
    await p.evaluate(async (b) => {
      const f = new FontFace(
        'Segoe',
        Uint8Array.from(atob(b), (c) => c.charCodeAt(0)),
      );
      await f.load();
      document.fonts.add(f);
      document.documentElement.style.fontFamily = 'Segoe';
    }, readFileSync(F).toString('base64'));
  await p.locator('.weather-now').waitFor();
  await p.waitForTimeout(200);
};
const at = async (w) => {
  await p.setViewportSize({ width: w + 40, height: 900 });
  await p.waitForTimeout(200);
  return p.evaluate(() => {
    const c = document.querySelector('.type-clock'),
      b = c.querySelector('.widget-body'),
      k = b.firstElementChild.getBoundingClientRect(),
      w = b.querySelector('.weather').getBoundingClientRect(),
      B = b.getBoundingClientRect();
    return {
      width: Math.round(B.width),
      side: w.left > k.right,
      right: Math.round(B.right - w.right),
      fits: b.scrollWidth <= b.clientWidth && w.right <= B.right - 19,
    };
  });
};
for (const [name, sec] of [
  ['Berlin', false],
  ['Neustadt an der Weinstraße', false],
  ['Berlin', true],
])
  await step(name + (sec ? ' +Sekunden' : ''), async () => {
    await set(name, sec);
    const r = {};
    for (const w of [800, 500, 400, 362, 300, 200]) r[w] = await at(w);
    ok(
      Object.values(r).every((x) => x.fits),
      'always fits',
      J(r),
    );
    ok(r[800].side && r[500].side && r[400].side, 'next to clock from 400px', J(r));
    ok(r[800].right === 24, 'at the right edge');
    ok(!r[200].side, 'below when narrow');
  });
ok((await overlaps(p)) === 0, 'no overlaps');
ok(!errors.length, 'no errors', J(errors));
await ctx.close();
