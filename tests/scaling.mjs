import { start, ok } from './helpers.mjs';
const scale = process.argv[2];
const tag = 'n' + scale;
const { ctx, p, errors } = await start(tag, true, {
  ignoreDefaultArgs: ['--hide-scrollbars'],
  viewport: null,
  extra: ['--force-device-scale-factor=' + scale, '--window-size=1707,1000'],
});
await ctx.addInitScript(() => {
  window.__e = [];
  addEventListener('error', (e) => __e.push(e.message));
});
await p.evaluate(async () => {
  for (let i = 0; i < 60; i++)
    await chrome.bookmarks.create({ parentId: '1', title: 'L' + i, url: 'https://l' + i + '.example/' });
});
const cdp = await ctx.newCDPSession(p);
const { windowId } = await cdp.send('Browser.getWindowForTarget');
const bad = [];
let n = 0,
  info;
for (const w of [1707, 1706, 1705, 1501, 1500, 1367, 1280, 1001, 803]) {
  await cdp.send('Browser.setWindowBounds', { windowId, bounds: { width: w, height: 900 } });
  await p.reload();
  await p.waitForTimeout(350);
  info = await p.evaluate(() => ({
    dpr: devicePixelRatio,
    iw: innerWidth,
    vbar: innerWidth - document.documentElement.clientWidth,
    hbar: innerHeight - document.documentElement.clientHeight,
    v: getComputedStyle(document.documentElement).getPropertyValue('--scrollbar'),
    e: __e,
  }));
  n++;
  if (info.hbar > 0 || info.e.length || !info.vbar) bad.push(info);
}
ok(
  !bad.length,
  `scale ${scale}: ${n} widths without horizontal bar`,
  JSON.stringify(bad.slice(0, 3)) + ' ' + bad.length + '/' + n,
);
ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
