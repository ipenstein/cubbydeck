import { start, ok, step, overlaps } from './helpers.mjs';
const real = process.argv[2] === 'real';
const { ctx, p, errors } = await start('s');
const J = JSON.stringify;
const d = p.locator('dialog[open]');
const C = p.locator('.type-clock');
const btn = (l, n) => l.getByRole('button', { name: n, exact: true });
let calls = [],
  mode = 'ok',
  code = 61,
  day = 1;
const cors = { 'access-control-allow-origin': '*' };
if (!real)
  await ctx.route(/open-meteo\.com\/v1/, (r) => {
    const u = new URL(r.request().url());
    calls.push(u);
    if (mode === 'down') return r.abort();
    const n = u.searchParams.get('name');
    const body = u.host.startsWith('geo')
      ? n === 'Nixda'
        ? {}
        : {
            results: (n === 'Einzig' ? [1] : [1, 2]).map((i) => ({
              name: n,
              latitude: 20.12345 * i,
              longitude: 8.98765,
              admin1: 'Land' + i,
              country: 'Deutschland',
            })),
          }
      : {
          current: { temperature_2m: -0.4, weather_code: code, is_day: day },
          daily: { temperature_2m_max: [6.4], temperature_2m_min: [-3.2], precipitation_probability_max: [40] },
        };
    return r.fulfill({ json: body, headers: cors });
  });
const open = async () => {
  await C.hover();
  await btn(C, 'Widget einstellen').click();
};
const input = d.getByLabel('Ort für das Wetter');
const save = async () => {
  await btn(d, 'Speichern').click();
  await p.waitForTimeout(400);
};
if (real) {
  await step('real service', async () => {
    await open();
    await input.fill('Berlin');
    await btn(d, 'Suchen').click();
    await d.getByLabel('Gefundene Orte').waitFor();
    await save();
    await p.locator('.weather-now').waitFor();
    console.log(await p.locator('.weather').textContent());
    ok(!errors.length, 'no errors', J(errors));
  });
  await ctx.close();
  process.exit();
}
await step('off by default', async () => {
  await p.reload();
  await p.waitForTimeout(500);
  ok(!calls.length && (await p.locator('.weather').count()) === 0, 'no request without place');
});
await step('search', async () => {
  await open();
  await input.fill('Nixda');
  await btn(d, 'Suchen').click();
  await p.waitForTimeout(200);
  ok(await d.getByText('Kein Ort namens „Nixda“').isVisible(), 'nothing found');
  await input.fill('Neustadt');
  await save();
  ok(await d.getByText('Wähle einen der gefundenen').isVisible(), 'several: must choose');
  await d.getByLabel('Gefundene Orte').selectOption('1');
  await save();
  const t = await p.locator('.weather').textContent();
  ok(
    t.includes('0°') && !t.includes('-0') && t.includes('Regen') && /[-−]3° \/ 6° · Regen 40 %Neustadt/.test(t),
    'shown',
    t,
  );
  const u = calls.at(-1).searchParams;
  ok(u.get('latitude') === '40.25', 'rounded coordinates', u.get('latitude'));
});
await step('enter + single', async () => {
  await open();
  await input.fill('Einzig');
  await input.press('Enter');
  await p.waitForTimeout(300);
  ok((await d.isVisible()) && (await d.getByLabel('Gefundene Orte').isVisible()), 'enter searches');
  await input.press('Enter');
  await p.waitForTimeout(400);
  ok(!(await d.isVisible()) && (await p.locator('.weather').textContent()).includes('Einzig'), 'enter again saves');
});
await step('cache', async () => {
  const n = calls.length;
  for (let i = 0; i < 3; i++) {
    await p.reload();
    await p.waitForTimeout(300);
  }
  ok(calls.length === n, 'new tabs ask nothing', [n, calls.length]);
  await open();
  await d.getByLabel('Sekunden').check();
  const g = calls.length;
  await save();
  ok(calls.length === g && (await p.locator('.weather-now').count()) === 1, 'other setting keeps place');
});
const age = (ms) =>
  p.evaluate(async (ms) => {
    const { readCache, writeCache } = await import(chrome.runtime.getURL('/lib/vault.js'));
    const w = await readCache('weather');
    for (const e of Object.values(w)) e.time -= ms;
    await writeCache('weather', w);
  }, ms);
await step('offline', async () => {
  mode = 'down';
  await age(3600e3);
  await p.reload();
  await p.waitForTimeout(500);
  ok((await p.locator('.weather-now').count()) === 1, '1h old still shown');
  await age(3 * 3600e3);
  await p.reload();
  await p.waitForTimeout(500);
  ok(await p.getByText('Wetter für Einzig gerade nicht verfügbar').isVisible(), 'too old: says so');
  await open();
  await input.fill('Bonn');
  await save();
  ok(await d.getByText('Ortssuche ist gerade nicht erreichbar').isVisible(), 'search error');
  await btn(d, 'Abbrechen').click();
  mode = 'ok';
});
await step('icons', async () => {
  const shots = [];
  for (const [c, x, t] of [
    [0, 1, 'Klar'],
    [1, 0, 'Überwiegend klar'],
    [2, 1, 'Teils bewölkt'],
    [3, 1, 'Bedeckt'],
    [45, 1, 'Nebel'],
    [63, 1, 'Regen'],
    [73, 1, 'Schnee'],
    [95, 1, 'Gewitter'],
  ]) {
    code = c;
    day = x;
    await p.evaluate(() => chrome.storage.local.remove('weather'));
    await p.reload();
    await p.locator('.weather-now').waitFor();
    if (!(await p.locator('.weather').textContent()).includes(t)) ok(false, t);
    shots.push(await p.locator('.weather .icon').evaluate((e) => e.outerHTML));
  }
  ok(new Set(shots).size === 8, '8 different icons');
  await p.evaluate((s) => {
    const e = document.createElement('div');
    e.id = 'x';
    e.style.cssText =
      'position:fixed;z-index:99;left:20px;top:600px;display:flex;gap:16px;background:#fff;color:#12737a;padding:16px';
    e.innerHTML = s.map((x) => x.replace('<svg', '<svg style="width:52px;height:52px"')).join('');
    document.body.append(e);
  }, shots);
});
await step('remove', async () => {
  await p.reload();
  await p.waitForTimeout(400);
  await open();
  await input.fill('');
  await save();
  ok((await p.locator('.weather').count()) === 0, 'empty place: no weather');
  ok((await overlaps(p)) === 0, 'no overlaps');
});
ok(!errors.filter((e) => !e.includes('ERR_FAILED')).length, 'no errors', J(errors));
await ctx.close();
