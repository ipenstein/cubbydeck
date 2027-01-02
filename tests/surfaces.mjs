import { start, ok, step, settingsTab } from './helpers.mjs';

const { ctx, p, errors } = await start('surfaces');
const dialog = p.locator('dialog[open]');
const board = (change) =>
  p.evaluate(async (settings) => {
    const { board } = await chrome.storage.local.get('board');
    Object.assign(board.settings, settings);
    await chrome.storage.local.set({ board: { ...board, by: 'test' } });
  }, change);

/** Contrast of normal and secondary text to what is really painted behind them. */
async function contrasts() {
  const widget = p.locator('.type-notes');
  const box = await widget.boundingBox();
  const shot = await p.screenshot({ clip: { x: box.x + box.width / 2, y: box.y + box.height - 25, width: 8, height: 8 } });
  return widget.evaluate(async (el, png) => {
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const luminance = (draw) => {
      canvas.clearRect(0, 0, 1, 1);
      draw();
      const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((v) =>
        v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const back = luminance(() => canvas.drawImage(image, 0, 0));
    const probe = document.createElement('i');
    el.append(probe);
    const ratio = (color) => {
      probe.style.color = color;
      const front = luminance(() => {
        canvas.fillStyle = getComputedStyle(probe).color;
        canvas.fillRect(0, 0, 1, 1);
      });
      return (Math.max(front, back) + 0.05) / (Math.min(front, back) + 0.05);
    };
    const result = { text: ratio('var(--text)'), muted: ratio('var(--muted)') };
    probe.remove();
    return result;
  }, shot.toString('base64'));
}

await step('mica without live blur', async () => {
  const draw = (color) => p.evaluate((c) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1600, height: 900 });
    const context = canvas.getContext('2d');
    context.fillStyle = c;
    context.fillRect(0, 0, 1600, 900);
    context.fillStyle = 'white';
    for (let x = 0; x < 1600; x += 40) context.fillRect(x, 0, 20, 900); // stripes, which the blur has to remove
    return canvas.toDataURL('image/jpeg', 0.9);
  }, color);
  const show = async (settings, image) => {
    await p.evaluate(async ([values, data]) => {
      const { board } = await chrome.storage.local.get('board');
      Object.assign(board.settings, { surface: 'mica', ...values });
      await chrome.storage.local.set({ ...(data && { backgroundImage: data }), board: { ...board, by: 'test' } });
    }, [settings, image]);
    await p.waitForTimeout(600);
  };
  const state = () => p.evaluate(() => {
    const { backdropFilter, backgroundImage } = getComputedStyle(document.querySelector('.type-notes'));
    return { backdropFilter, image: /url\("data:image\/png[^"]*/.exec(backgroundImage)?.[0] ?? null, kept: JSON.parse(localStorage.getItem('blurredCopies') ?? '[]').length };
  });
  await show({ background: 'default' });
  let now = await state();
  ok(now.backdropFilter === 'none' && now.image === null, 'gradients need no blur', JSON.stringify(now));
  await show({ background: 'image' }, await draw('#c02020'));
  const red = await state();
  ok(red.backdropFilter === 'none' && red.image && red.kept === 1, 'an image has a blurred copy', JSON.stringify(red).slice(0, 200));
  const copy = await p.evaluate(async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    const context = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d');
    context.drawImage(image, 0, 0);
    const row = context.getImageData(0, image.height >> 1, image.width, 1).data;
    const green = Array.from({ length: image.width }, (_, i) => row[i * 4 + 1]);
    return { size: [image.width, image.height], bytes: src.length, range: Math.max(...green) - Math.min(...green), corner: green[0] };
  }, red.image.slice(5));
  ok(copy.size.join() === '192,108' && copy.bytes < 60000, 'small, in the same shape', JSON.stringify(copy));
  ok(copy.range < 40 && copy.corner > 60, 'soft up to its edges', JSON.stringify(copy));
  await p.reload();
  await p.waitForSelector('.widget');
  await p.waitForTimeout(400);
  ok((await state()).image === red.image, 'kept for the next tab');
  await show({}, await draw('#2020c0'));
  now = await state();
  ok(now.image && now.image !== red.image && now.kept === 2, 'follows another image');
  for (const color of ['#111', '#222', '#333', '#444']) await show({}, await draw(color));
  ok((await state()).kept === 4, 'only keeps the last ones');
  await show({ surface: 'paper' });
  ok((await state()).image === null, 'gone with mica');
});

await step('readable on any background', async () => {
  for (const colorScheme of ['light', 'dark']) {
    await p.emulateMedia({ colorScheme });
    for (const backgroundColor of ['#000000', '#ffffff', '#3d5f33', '#ffcc00', '#2030ff']) {
      for (const [surface, cover] of [['mica', 0], ['mica', 40], ['mica', 100], ['paper', 0]]) {
        for (const gradient of [false, true]) {
          await board({ surface, cover, background: 'color', backgroundColor, gradient });
          await p.waitForTimeout(120);
          const { text, muted } = await contrasts();
          ok(text >= 7 && muted >= 4.5, `${surface} ${cover} %, ${colorScheme}, ${backgroundColor}${gradient ? ', gradient' : ''}`, `text ${text.toFixed(1)}, secondary ${muted.toFixed(1)}`);
        }
      }
    }
    await board({ surface: 'mica', cover: 0, background: 'default' });
    await p.waitForTimeout(150);
    const plain = await contrasts();
    ok(plain.text >= 7 && plain.muted >= 4.5, `mica, ${colorScheme}, default`, JSON.stringify(plain));
    for (const color of ['#000000', '#ffffff', '#f0d060', '#30a0ff', '#701020']) {
      const image = await p.evaluate((c) => {
        const canvas = Object.assign(document.createElement('canvas'), { width: 800, height: 500 });
        const context = canvas.getContext('2d');
        context.fillStyle = c;
        context.fillRect(0, 0, 800, 500);
        return canvas.toDataURL('image/png');
      }, color);
      await p.evaluate((data) => chrome.storage.local.set({ backgroundImage: data }), image);
      await board({ surface: 'mica', cover: 0, background: 'image' });
      await p.waitForTimeout(350);
      const { text, muted } = await contrasts();
      ok(text >= 7 && muted >= 4.5, `mica, ${colorScheme}, picture ${color}`, `text ${text.toFixed(1)}, secondary ${muted.toFixed(1)}`);
    }
  }
});

await step('notes in the other color scheme', async () => {
  const wanted = async (scheme) => p.evaluate(async (scheme) => {
    const s = await import(chrome.runtime.getURL('/lib/store.js'));
    await s.update((d) => { Object.values(d.widgets).find((w) => w.type === 'notes').config.scheme = scheme; });
  }, scheme);
  for (const [colorScheme, own] of [['light', 'dark'], ['dark', 'light']]) {
    await p.emulateMedia({ colorScheme });
    await wanted(own);
    const check = async (name) => {
      const { text, muted } = await contrasts();
      ok(text >= 7 && muted >= 4.5, `${own} note, ${name}`, `text ${text.toFixed(1)}, secondary ${muted.toFixed(1)}`);
    };
    for (const surface of ['mica', 'paper']) {
      await board({ surface, cover: 0, background: 'default' });
      await p.waitForTimeout(150);
      await check(`${surface}, default`);
      for (const backgroundColor of ['#000000', '#ffffff', '#3d5f33', '#ffcc00', '#2030ff']) {
        await board({ background: 'color', backgroundColor, gradient: true });
        await p.waitForTimeout(120);
        await check(`${surface}, ${backgroundColor}`);
      }
    }
    for (const color of ['#000000', '#ffffff', '#f0d060']) {
      const image = await p.evaluate((c) => {
        const canvas = Object.assign(document.createElement('canvas'), { width: 800, height: 500 });
        const context = canvas.getContext('2d');
        context.fillStyle = c;
        context.fillRect(0, 0, 800, 500);
        return canvas.toDataURL('image/png');
      }, color);
      await p.evaluate((data) => chrome.storage.local.set({ backgroundImage: data }), image);
      await board({ surface: 'mica', background: 'image' });
      await p.waitForTimeout(350);
      await check(`mica, picture ${color}`);
    }
  }
  await wanted('board');
});

await step('paper', async () => {
  await p.emulateMedia({ colorScheme: 'light' });
  await board({ surface: 'paper', background: 'default' });
  await p.waitForTimeout(150);
  const look = () => p.evaluate(() => ({
    page: getComputedStyle(document.body).backgroundColor,
    text: getComputedStyle(document.body).color,
    grain: getComputedStyle(document.querySelector('.widget')).backgroundImage,
    onPage: getComputedStyle(document.body, '::before').content !== 'none',
  }));
  const paper = await look();
  ok(paper.page === 'rgb(234, 223, 203)' && paper.text === 'rgb(46, 38, 32)', 'warm colors', JSON.stringify(paper));
  ok(paper.grain.includes('grain.webp') && paper.onPage, 'grain on widgets and page');
  ok(await p.evaluate(async () => (await fetch('grain.webp')).ok), 'the picture of the grain exists');
  await board({ background: 'image' });
  await p.waitForTimeout(150);
  ok(!(await look()).onPage, 'no grain on a picture');

  /** Shows a picture of stripes [color, share] and returns the color of the widgets. */
  const picture = (...stripes) => p.evaluate(async (list) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 400, height: 300 });
    const context = canvas.getContext('2d');
    let x = 0;
    for (const [color, share] of list) {
      context.fillStyle = color;
      context.fillRect(x, 0, 400 * share, 300);
      x += 400 * share;
    }
    await chrome.storage.local.set({ backgroundImage: canvas.toDataURL('image/jpeg', 0.9) });
    const { board } = await chrome.storage.local.get('board');
    await chrome.storage.local.set({ board: { ...board, by: 'test' } });
    await new Promise((resolve) => setTimeout(resolve, 400));
    const probe = document.createElement('canvas').getContext('2d');
    probe.fillStyle = getComputedStyle(document.querySelector('.widget')).backgroundColor;
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
    return { r, g, b, toned: document.body.classList.contains('toned') };
  }, stripes);
  const text = JSON.stringify;
  const plain = await picture(['#777777', 1]);
  ok(!plain.toned && plain.r === 253 && plain.b === 238, 'a gray picture leaves the paper as it is', text(plain));
  const green = await picture(['#2f8f4a', 0.6], ['#d8d8d8', 0.4]);
  ok(green.toned && green.g > green.r, 'a forest makes it greenish', text(green));
  const blue = await picture(['#3b82d0', 0.7], ['#e08030', 0.3]);
  ok(blue.b > plain.b + 3, 'the color with the larger share counts', text(blue));
  const speck = await picture(['#dddddd', 0.97], ['#ff0000', 0.03]);
  ok(Math.abs(speck.g - plain.g) <= 4, 'a small speck hardly does', text(speck));
  await picture(['#3b82d0', 0.7], ['#e08030', 0.3]);
  await p.reload();
  await p.waitForSelector('.widget');
  await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.body.classList.contains('toned')), 'stays after a reload');
  for (const colorScheme of ['light', 'dark']) {
    await p.emulateMedia({ colorScheme });
    await p.waitForTimeout(150);
    const ratio = await contrasts();
    ok(ratio.text >= 7 && ratio.muted >= 4.5, `readable, ${colorScheme}`, text(ratio));
  }
  await board({ surface: 'mica' });
  await p.waitForTimeout(150);
  ok(!(await p.evaluate(() => document.body.classList.contains('toned'))), 'only for paper');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
