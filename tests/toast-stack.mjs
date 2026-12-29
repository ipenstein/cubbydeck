import { start, ok, step } from './helpers.mjs';
const { ctx, p, errors } = await start('r');
const J = JSON.stringify;
const T = p.locator('.toast:not([inert])');
const show = (m, a) =>
  p.evaluate(
    async ([m, a]) => {
      const { toast } = await import(chrome.runtime.getURL('/lib/ui.js'));
      toast(
        m,
        a && {
          label: 'Rückgängig',
          run() {
            (window.__u ??= []).push(m);
          },
        },
      );
    },
    [m, a],
  );
const boxes = () =>
  T.evaluateAll((x) =>
    x.map((e) => {
      const b = e.getBoundingClientRect();
      return [e.children[1].textContent, Math.round(b.top), Math.round(b.bottom)];
    }),
  );
const W = (n) => p.locator('.widget', { has: p.locator('h2', { hasText: new RegExp('^' + n + '$') }) });
await p.mouse.move(5, 5);
await step('stack', async () => {
  await show('Eins', true);
  await p.waitForTimeout(300);
  await show('Zwei mit etwas mehr Text', true);
  const r = await p.evaluate(
    () =>
      new Promise((d) => {
        const r = [],
          t0 = performance.now();
        const f = () => {
          r.push(Math.round(document.querySelector('.toast').getBoundingClientRect().top));
          performance.now() - t0 < 300 ? requestAnimationFrame(f) : d(r);
        };
        f();
      }),
  );
  ok(new Set(r).size >= 5 && r.every((v, i) => !i || v <= r[i - 1]), 'older glides up', J(r));
  await show('Drei', false);
  await p.waitForTimeout(350);
  const b = await boxes();
  ok(
    J(b.map((x) => x[0])) === '["Eins","Zwei mit etwas mehr Text","Drei"]' &&
      b.every((x, i) => !i || x[1] - b[i - 1][2] === 8) &&
      b[2][2] === 876,
    'three stacked, newest below',
    J(b),
  );
});
await step('hover pauses all', async () => {
  await T.nth(1).hover();
  await p.waitForTimeout(100);
  const w = () =>
    p.evaluate(() => [...document.querySelectorAll('.toast-progress')].map((e) => e.getBoundingClientRect().width));
  const a = J(await w());
  await p.waitForTimeout(400);
  ok(J(await w()) === a, 'all stopped');
  await show('Vier', false);
  await p.waitForTimeout(300);
  const f = (await w()).at(-1);
  await p.waitForTimeout(200);
  ok((await w()).at(-1) === f, 'new one waits too');
});
await step('undo in the middle', async () => {
  await T.nth(1).getByRole('button').click();
  ok(J(await p.evaluate(() => window.__u)) === '["Zwei mit etwas mehr Text"]', 'right action');
  await p.mouse.move(5, 5);
  await p.waitForTimeout(400);
  const b = await boxes();
  ok(
    J(b.map((x) => x[0])) === '["Eins","Drei","Vier"]' && b.every((x, i) => !i || x[1] - b[i - 1][2] === 8),
    'gap closed',
    J(b),
  );
  ok((await p.locator('.toast').count()) === 3, 'removed');
});
await step('expire separately', async () => {
  await p.waitForTimeout(4300);
  ok(J((await boxes()).map((x) => x[0])) === '["Eins"]', '4s ones gone, 8s one stays', J(await boxes()));
  await p.waitForTimeout(3600);
  ok((await p.locator('.toast').count()) === 0, 'all gone', J(await boxes()));
});
await step('max', async () => {
  for (let i = 0; i < 7; i++) await show('T' + i, false);
  await p.waitForTimeout(350);
  ok(J((await boxes()).map((x) => x[0])) === '["T2","T3","T4","T5","T6"]', 'at most 5', J(await boxes()));
  await p.waitForTimeout(4200);
});
await step('real undo, any order', async () => {
  const names = () => W('Lesezeichenleiste').locator('.label').allTextContents();
  const before = J(await names());
  const del = async (n) => {
    const li = W('Lesezeichenleiste').locator('li', { hasText: n });
    await li.hover();
    await li.locator('.edit').click();
    await p.locator('dialog[open]').getByRole('button', { name: 'Löschen' }).click();
    await p.waitForTimeout(150);
  };
  await p.evaluate(async () => {
    await chrome.bookmarks.create({ parentId: '1', title: 'Letztes', url: 'https://z.example/' });
  });
  await p.waitForTimeout(200);
  const all = await names();
  await del('Letztes');
  await del('GitHub');
  await T.first().getByRole('button').click();
  await p.waitForTimeout(250);
  await T.first().getByRole('button').click();
  await p.waitForTimeout(300);
  const now = await names();
  ok(J([...now].sort()) === J([...all].sort()), 'both bookmarks back', J(now));
  ok(now[0] === 'GitHub' && now.at(-1) === 'Letztes', 'in place', J(now));
  await W('Stream').getByRole('button', { name: 'Widget entfernen' }).click();
  await p.waitForTimeout(150);
  await W('Home').getByRole('button', { name: 'Widget entfernen' }).click();
  await p.waitForTimeout(150);
  await T.first().getByRole('button').click();
  await p.waitForTimeout(250);
  await T.first().getByRole('button').click();
  await p.waitForTimeout(300);
  ok((await W('Stream').count()) === 1 && (await W('Home').count()) === 1, 'both widgets back');
});
ok(!errors.length, 'no errors', J(errors));
await ctx.close();
