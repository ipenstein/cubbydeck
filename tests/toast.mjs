import { start, ok, step } from './helpers.mjs';
const { ctx, p, errors } = await start('o');
const J = JSON.stringify;
const T = p.locator('.toast');
const show = (a) =>
  p.evaluate(async (a) => {
    const { toast } = await import(chrome.runtime.getURL('/lib/ui.js'));
    toast(
      '4 Einnahmen eingetragen',
      a && {
        label: 'Rückgängig',
        run() {
          window.__u = (window.__u ?? 0) + 1;
        },
      },
    );
  }, a);
const watch = (ms) =>
  p.evaluate(
    (ms) =>
      new Promise((d) => {
        const r = [],
          t0 = performance.now();
        const f = () => {
          const e = document.querySelector('.toast');
          const b = e?.getBoundingClientRect(),
            g = e?.querySelector('.toast-progress').getBoundingClientRect();
          r.push([
            Math.round(performance.now() - t0),
            b ? Math.round(b.top) : null,
            b ? +(g.width / b.width).toFixed(3) : null,
            b ? Math.round(b.left + b.width / 2) : null,
          ]);
          performance.now() - t0 < ms ? requestAnimationFrame(f) : d(r);
        };
        f();
      }),
    ms,
  );
await p.mouse.move(5, 5);
await step('4s toast', async () => {
  await show(false);
  const r = await watch(4700);
  const v = r.filter((x) => x[1] !== null);
  const rest = Math.min(...v.map((x) => x[1]));
  ok(
    v[0][1] > rest + 15 && new Set(r.filter((x) => x[0] < 260).map((x) => x[1])).size >= 5,
    'slides in',
    J(r.slice(0, 16)),
  );
  ok(
    v.every((x) => Math.abs(x[3] - 750) < 2),
    'centred',
  );
  const at = (t) => r.find((x) => x[0] >= t)[2];
  ok(Math.abs(at(2000) - 0.5) < 0.04 && at(1000) < at(3000), 'bar fills evenly', [at(1000), at(2000), at(3000)]);
  const gone = r.find((x) => x[1] === null);
  ok(gone && gone[0] > 4100 && gone[0] < 4500, 'gone after 4s + slide', J(gone));
  const out = r.filter((x) => x[0] > 3990 && x[1] !== null).map((x) => x[1]);
  ok(out.at(-1) > rest + 15 && new Set(out).size >= 5, 'slides out', J(out));
  ok(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight), 'no scrollbar from it');
});
await step('hover pauses', async () => {
  await show(true);
  await p.waitForTimeout(700);
  await T.hover();
  await p.waitForTimeout(200);
  const w = () => T.locator('.toast-progress').evaluate((e) => e.getBoundingClientRect().width);
  const a = await w();
  await p.waitForTimeout(500);
  ok((await w()) === a, 'stopped');
  await p.mouse.move(5, 5);
  await p.waitForTimeout(300);
  ok((await w()) > a, 'continues');
});
await step('undo', async () => {
  await T.getByRole('button').click();
  ok((await p.evaluate(() => window.__u)) === 1, 'action ran');
  await p.waitForTimeout(350);
  ok((await T.count()) === 0, 'leaves at once');
});
await step('reduced motion', async () => {
  await p.mouse.move(5, 5);
  await p.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await show(true);
  await p.waitForTimeout(60);
  const a = await T.boundingBox();
  await p.waitForTimeout(200);
  ok((await T.boundingBox()).y === a.y, 'no slide');
  await p.waitForTimeout(3000);
});
ok(!errors.length, 'no errors', J(errors));
await ctx.close();
