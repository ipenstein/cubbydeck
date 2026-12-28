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

await step('settings', async () => {
  const open = () => p.locator('#toolbar').getByRole('button', { name: 'Einstellungen' }).click().then(() => settingsTab(p, 'Widgets'));
  ok((await p.locator('body').getAttribute('data-surface')) === 'smooth', 'starts smooth');
  await open();
  const opacity = dialog.getByRole('slider', { name: /^Deckkraft/ });
  ok((await opacity.inputValue()) === '100', 'fully opaque by default');
  const blur = () => p.locator('.type-notes').evaluate((el) => getComputedStyle(el).backdropFilter);
  ok((await blur()) === 'none', 'nothing to blur then');
  const surface = dialog.getByRole('combobox', { name: /^Hintergrund der Widgets/ });
  await surface.selectOption('mica');
  ok(!(await opacity.isVisible()), 'opacity only offered for smooth');
  await surface.selectOption('smooth');
  await opacity.fill('75');
  ok(await dialog.getByText('75 %').isVisible(), 'shows the value');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(300);
  await p.reload();
  await p.waitForSelector('.widget');
  const style = await p.locator('.type-notes').evaluate((el) => {
    const { backdropFilter, backgroundColor } = getComputedStyle(el);
    return { backdropFilter, backgroundColor };
  });
  ok(style.backdropFilter.includes('blur'), 'blurred', JSON.stringify(style));
  ok(style.backgroundColor.includes('0.75'), 'translucent as chosen', JSON.stringify(style));
});

await step('boards from before', async () => {
  const after = async (settings) => {
    await p.evaluate(async (change) => {
      const { board } = await chrome.storage.local.get('board');
      delete board.settings.opacity;
      Object.assign(board.settings, change);
      await chrome.storage.local.set({ board: { ...board, by: 'test' } });
    }, settings);
    await p.waitForTimeout(150);
    return p.evaluate(() => [document.body.dataset.surface, document.body.style.getPropertyValue('--opacity'), document.body.classList.contains('glass')].join());
  };
  for (const [settings, expected] of [
    [{ surface: 'solid', opacity: 60 }, 'smooth,100%,false'],
    [{ surface: 'acrylic', opacity: 75 }, 'smooth,75%,true'],
    [{ surface: 'acrylic' }, 'smooth,60%,true'],
    [{ surface: 'mica', opacity: 60 }, 'mica,60%,true'],
    [{ surface: undefined }, 'smooth,100%,false'],
  ]) {
    const now = await after(settings);
    ok(now === expected, `${settings.surface} ${settings.opacity ?? ''}`, now);
  }
});

await step('readable on any background', async () => {
  for (const colorScheme of ['light', 'dark']) {
    await p.emulateMedia({ colorScheme });
    for (const backgroundColor of ['#000000', '#ffffff', '#3d5f33', '#ffcc00', '#2030ff']) {
      for (const [surface, opacity, forText, forMuted] of [
        ['smooth', 40, 4.5, 3],
        ['smooth', 60, 7, 4.5],
        ['smooth', 100, 7, 4.5],
        ['mica', 60, 7, 4.5],
        ['paper', 60, 7, 4.5],
      ]) {
        await board({ surface, opacity, background: 'color', backgroundColor });
        await p.waitForTimeout(150);
        const { text, muted } = await contrasts();
        ok(
          text >= forText && muted >= forMuted,
          `${surface}, ${colorScheme}, ${backgroundColor}, ${opacity} %`,
          `text ${text.toFixed(1)}, secondary ${muted.toFixed(1)}`,
        );
      }
    }
  }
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
  // White text on the headers of the strong look
  const lowest = await p.evaluate(() => Math.min(...['slate', 'red', 'orange', 'green', 'teal', 'blue', 'violet', 'pink'].map((color) => {
    const el = document.createElement('i');
    el.dataset.color = color;
    document.body.append(el);
    const hex = getComputedStyle(el).getPropertyValue('--tint').trim();
    el.remove();
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
  })));
  ok(lowest >= 4.5, 'strong headers are readable', lowest.toFixed(2));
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
