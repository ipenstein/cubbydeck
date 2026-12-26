import { start, ok, step, overlaps } from './helpers.mjs';
const { ctx, p, errors } = await start('k');
const J = JSON.stringify;
const L = 'Lesezeichenleiste';
const W = (n) => p.locator('.widget', { has: p.locator('h2', { hasText: new RegExp('^' + n + '$') }) });
const H = async (n) => (await W(n).boundingBox()).height;
// klickt und misst jeden Frame: Höhe des Widgets, Abstand zum nächsten darunter
const run = (name, below, clicks = [0], ms = 500) =>
  p.evaluate(
    async ([name, below, clicks, ms]) => {
      const f = (n) => [...document.querySelectorAll('.widget')].find((w) => w.querySelector('h2').textContent === n);
      const a = f(name),
        b = f(below),
        t0 = performance.now(),
        r = [];
      const todo = [...clicks];
      return new Promise((done) => {
        const tick = () =>
          setTimeout(() => {
            const t = performance.now() - t0;
            if (todo.length && t >= todo[0]) {
              todo.shift();
              a.querySelector('.collapse').click();
            }
            const x = a.getBoundingClientRect(),
              y = b.getBoundingClientRect();
            r.push([Math.round(t), Math.round(x.height), Math.round(y.top - x.bottom)]);
            t < ms ? requestAnimationFrame(tick) : done(r);
          });
        requestAnimationFrame(tick);
      });
    },
    [name, below, clicks, ms],
  );
const check = (r, name) => {
  const hs = r.map((x) => x[1]);
  const lo = Math.min(...hs),
    hi = Math.max(...hs);
  const mid = new Set(hs.filter((h) => h > lo + 2 && h < hi - 2));
  ok(mid.size >= 4, name + ': smooth steps', J(hs));
  const last = r.findLastIndex((x, i) => i && x[1] !== r[i - 1][1]);
  const first = r.findIndex((x, i) => i && x[1] !== r[i - 1][1]);
  ok(r[last][0] - r[first][0] < 260, name + ': short', r[last][0] - r[first][0]);
  ok(
    r.every((x) => Math.abs(x[2] - 18) <= 1),
    name + ': next widget follows',
    J(r.map((x) => x[2])),
  );
  return hs;
};
await step('auto height', async () => {
  const h = await H(L);
  let hs = check(await run(L, 'Games'), 'collapse');
  ok(
    hs.every((v, i) => !i || v <= hs[i - 1]),
    'only shrinks',
    J(hs),
  );
  ok((await H(L)) === 46 && !(await W(L).locator('.widget-body').isVisible()), 'collapsed', await H(L));
  hs = check(await run(L, 'Games'), 'expand');
  ok(
    hs.every((v, i) => !i || v >= hs[i - 1]),
    'only grows',
    J(hs),
  );
  ok((await H(L)) === h, 'original height');
  ok((await overlaps(p)) === 0, 'no overlaps');
});
await step('interrupted', async () => {
  const h = await H(L);
  const hs = (await run(L, 'Games', [0, 80], 600)).map((x) => x[1]);
  ok(
    hs.every((v, i) => !i || Math.abs(v - hs[i - 1]) < h * 0.6),
    'no jump when clicked twice',
    J(hs),
  );
  ok((await H(L)) === h, 'ends expanded');
});
await step('set height', async () => {
  const b = await W(L).boundingBox();
  await p.mouse.move(b.x + 80, b.y + b.height + 9);
  await p.mouse.down();
  await p.mouse.move(b.x + 80, b.y + b.height - 60, { steps: 5 });
  await p.mouse.up();
  await p.waitForTimeout(300);
  const h = await H(L);
  const hs = check(await run(L, 'Games'), 'sized collapse');
  ok(Math.max(...hs) <= Math.round(h) + 1, 'never higher than set', J(hs));
  await run(L, 'Games');
  ok((await H(L)) === h, 'set height back', [h, await H(L)]);
});
await step('notes keep text', async () => {
  await p.locator('.notes').fill('bleibt');
  await W('Notizen').getByRole('button', { name: 'Einklappen' }).click();
  await p.waitForTimeout(300);
  await p.reload();
  await p.waitForTimeout(500);
  ok((await H('Notizen')) === 46, 'collapsed after reload');
  await W('Notizen').getByRole('button', { name: 'Ausklappen' }).click();
  await p.waitForTimeout(300);
  ok((await p.locator('.notes').inputValue()) === 'bleibt', 'text there');
});
await step('reduced motion', async () => {
  await p.emulateMedia({ reducedMotion: 'reduce' });
  const hs = (await run(L, 'Games')).map((x) => x[1]);
  ok(new Set(hs).size <= 2, 'no animation if unwanted', J(hs));
});
ok(!errors.length, 'no errors', J(errors));
await ctx.close();
