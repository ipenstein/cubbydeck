import { start, ok, colsOf, overlaps } from './helpers.mjs';
const [w, hh, many] = [+process.argv[2], +process.argv[3], process.argv[4] === 'many'];
const { ctx, p, errors } = await start('x', false, { viewport: { width: w, height: hh } });
await p.evaluate(async (many) => {
  for (let i = 0; i < (many ? 60 : 6); i++)
    await chrome.bookmarks.create({ parentId: '1', title: 'B' + i, url: `https://b${i}.example/` });
  for (const t of ['Nachrichten', 'Rezepte', 'Reisen', 'Vierter']) {
    const f = await chrome.bookmarks.create({ parentId: '1', title: t });
    for (let i = 0; i < (many ? 25 : 3); i++)
      await chrome.bookmarks.create({ parentId: f.id, title: t + i, url: `https://${t}${i}.example/` });
  }
  await chrome.storage.local.clear();
}, many);
await p.reload();
await p.waitForTimeout(600);
const c = await colsOf(p);
const sh = await p.evaluate(() => document.documentElement.scrollHeight);
const n = c.flat().length;
ok(
  n === 8 && (await overlaps(p)) === 0 && !errors.length,
  `${w}x${hh} ${many ? 'many' : 'few'}: ${c.length} columns, page ${sh}px`,
  n,
);
if (!many && w >= 1700) ok(sh <= hh, 'all visible without scrolling', sh);
const look = await p.evaluate(() => [document.body.dataset.surface, document.body.className, document.body.dataset.background].join());
ok(look === 'mica,glass outlined mesh,default', 'mica on the default gradient', look);
await ctx.close();
