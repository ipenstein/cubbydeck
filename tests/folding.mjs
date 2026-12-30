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
await step('without a header', async () => {
  const setHeader = async (on) => {
    await W(L).hover();
    await W(L).getByRole('button', { name: 'Widget einstellen' }).click();
    await p.locator('dialog[open]').getByLabel('Kopfzeile anzeigen').setChecked(on);
    await p.locator('dialog[open]').getByRole('button', { name: 'Speichern' }).click();
    await p.waitForTimeout(300);
  };
  const title = () => W(L).locator('h2').isVisible();
  await setHeader(false);
  const h = await H(L);
  ok(!(await title()), 'no title while open');
  let hs = check(await run(L, 'Games'), 'bare collapse');
  ok(hs.every((v, i) => !i || v <= hs[i - 1] + 1), 'bare: only shrinks', J(hs));
  ok((await H(L)) === 46 && (await title()), 'shows the header while collapsed', await H(L));
  await p.reload();
  await p.waitForTimeout(500);
  ok((await H(L)) === 46 && (await title()), 'also after a reload');
  hs = check(await run(L, 'Games'), 'bare expand');
  ok(hs.every((v, i) => !i || v >= hs[i - 1] - 1), 'bare: only grows', J(hs));
  ok((await H(L)) === h && !(await title()), 'header is gone again', [h, await H(L)]);
  const twice = (await run(L, 'Games', [0, 80], 600)).map((x) => x[1]);
  ok(twice.every((v, i) => !i || Math.abs(v - twice[i - 1]) < h * 0.6) && (await H(L)) === h && !(await title()), 'bare: clicked twice', J(twice));
  await setHeader(true);
  await run(L, 'Games');
  await setHeader(false);
  ok((await H(L)) === h, 'opens when the header is turned off', await H(L));
  await setHeader(true);
  ok((await overlaps(p)) === 0, 'no overlaps');
});
await step('no jump without a header', async () => {
  const results = {};
  for (const surface of ['mica', 'paper']) {
    for (const height of [undefined, 0.4]) {
      await p.evaluate(async ([surface, height]) => {
        const { board } = await chrome.storage.local.get('board');
        const bar = Object.values(board.widgets).find((w) => w.config.view === 'tiles');
        board.settings.surface = surface;
        Object.assign(bar, { header: false, collapsed: true });
        for (const items of Object.values(board.profiles[0].layouts)) for (const item of items.flat()) if (item.id === bar.id) item.height = height;
        await chrome.storage.local.set({ board: { ...board, by: 'test' } });
      }, [surface, height]);
      await p.reload();
      await p.waitForSelector('.widget');
      await p.waitForTimeout(400);
      // Height of the widget and distance of its content from the top, in each frame
      const frames = await p.evaluate(async () => {
        const el = document.querySelector('.type-bookmarks:has(.view-tiles)');
        const list = [];
        el.querySelector('.collapse').click();
        const start = performance.now();
        while (performance.now() - start < 450) {
          await new Promise(requestAnimationFrame);
          const box = el.getBoundingClientRect();
          list.push([box.height, el.querySelector('.bookmarks').getBoundingClientRect().top - box.top]);
        }
        return list;
      });
      const end = frames.at(-1);
      const last = frames.findLast((f) => Math.abs(f[0] - end[0]) > 0.01 || Math.abs(f[1] - end[1]) > 0.01);
      const jump = Math.max(Math.abs(last[0] - end[0]), Math.abs(last[1] - end[1]));
      results[`${surface} ${height ?? 'auto'}`] = Math.round(jump * 10) / 10;
    }
  }
  ok(Object.values(results).every((x) => x < 8), 'ends smoothly on every surface', J(results));
  await p.evaluate(async () => {
    const { board } = await chrome.storage.local.get('board');
    const bar = Object.values(board.widgets).find((w) => w.config.view === 'tiles');
    board.settings.surface = 'mica';
    Object.assign(bar, { header: true, collapsed: false });
    for (const items of Object.values(board.profiles[0].layouts)) for (const item of items.flat()) if (item.id === bar.id) delete item.height;
    await chrome.storage.local.set({ board: { ...board, by: 'test' } });
  });
  await p.reload();
  await p.waitForSelector('.widget');
  await p.waitForTimeout(400);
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
