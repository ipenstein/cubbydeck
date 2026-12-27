import { start, ok, step, settingsTab } from './helpers.mjs';

const { ctx, p, errors } = await start('acrylic');
const dialog = p.locator('dialog');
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
  ok((await p.locator('body').getAttribute('data-surface')) === 'solid', 'solid by default');
  await open();
  const opacity = dialog.getByLabel('Deckkraft');
  ok(!(await opacity.isVisible()), 'opacity only offered for acrylic');
  await dialog.getByRole('combobox', { name: /^Hintergrund der Widgets/ }).selectOption('acrylic');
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

await step('readable on any background', async () => {
  for (const colorScheme of ['light', 'dark']) {
    await p.emulateMedia({ colorScheme });
    for (const backgroundColor of ['#000000', '#ffffff', '#3d5f33', '#ffcc00']) {
      for (const [surface, opacity, forText, forMuted] of [
        ['acrylic', 40, 4.5, 3],
        ['acrylic', 60, 7, 4.5],
        ['mica', 60, 7, 4.5],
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

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
