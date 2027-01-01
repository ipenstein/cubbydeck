import { start, ok, step } from './helpers.mjs';

const { ctx, p, errors } = await start('accent');
const dialog = p.locator('dialog[open]');
const home = p.locator('.widget', { has: p.locator('h2', { hasText: /^Home$/ }) });
const close = home.getByRole('button', { name: 'Widget entfernen' });
const away = async () => {
  await p.mouse.move(700, 5);
  await p.waitForTimeout(100);
};
const style = (locator, name) => locator.evaluate((el, n) => getComputedStyle(el)[n], name);
const TRANSPARENT = 'rgba(0, 0, 0, 0)';

await step('quiet headers', async () => {
  await away();
  ok((await style(home.locator('header'), 'backgroundColor')) === TRANSPARENT, 'header without a color');
  ok((await style(close, 'opacity')) === '0', 'icons hidden');
  await home.locator('.widget-body').hover();
  ok((await style(close, 'opacity')) !== '0', 'icons appear when pointing at the widget');
  await away();
  await p.keyboard.press('Tab');
  await home.locator('.grip').focus();
  await p.keyboard.press('Tab');
  ok((await style(close, 'opacity')) !== '0', 'icons appear for the keyboard');
});

await step('focus on the page', async () => {
  for (const scheme of ['light', 'dark']) {
    await p.emulateMedia({ colorScheme: scheme });
    for (const name of ['Widget hinzufügen', 'Einstellungen']) {
      const button = p.locator('#toolbar').getByRole('button', { name });
      await p.keyboard.press('Shift');
      await button.focus();
      // The weakest contrast on any gray: the better one of the two rings counts.
      const worst = await button.evaluate((el) => {
        const light = (color) => {
          const c = new OffscreenCanvas(1, 1).getContext('2d');
          c.fillStyle = color;
          c.fillRect(0, 0, 1, 1);
          const [r, g, b] = [...c.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const s = getComputedStyle(el);
        const rings = [s.outlineColor, s.boxShadow.match(/^(\w+\(.*?\))/)?.[1] ?? 'transparent'].map(light);
        const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        return Math.min(...Array.from({ length: 101 }, (_, i) => Math.max(...rings.map((ring) => contrast(ring, i / 100)))));
      });
      ok(worst >= 3, `ring of "${name}" stands out on every page color, ${scheme}`, worst);
    }
  }
  await p.emulateMedia({ colorScheme: null });
});

await step('grip', async () => {
  const grip = home.locator('.grip');
  await away();
  await p.evaluate(() => document.activeElement.blur());
  const quiet = await style(grip, 'color');
  await home.locator('.widget-body').hover();
  const pointed = await style(grip, 'color');
  await away();
  ok(pointed !== quiet && (await style(grip, 'color')) === quiet, 'gets the accent color when pointing at the widget', `${quiet} ${pointed}`);
  await home.locator('.entry').first().focus();
  ok((await style(grip, 'color')) === pointed, 'and while something in the widget has the focus');
  await p.evaluate(() => document.activeElement.blur());
});

await step('collapsed', async () => {
  await home.getByRole('button', { name: 'Einklappen' }).click();
  await p.mouse.move(700, 5);
  await p.evaluate(() => document.activeElement.blur());
  await p.waitForTimeout(350);
  ok((await style(home.locator('.collapse'), 'opacity')) !== '0', 'arrow stays visible while collapsed');
  ok((await style(close, 'opacity')) === '0', 'other icons stay hidden');
  await home.getByRole('button', { name: 'Ausklappen' }).click();
  await p.waitForTimeout(350);
});

const vars = (page = p) => page.evaluate(() => ['--accent', '--accent-fill', '--on-accent'].map((x) => document.documentElement.style.getPropertyValue(x)).join('|'));
const set = async (settings, image) => {
  await p.evaluate(async ([values, data]) => {
    const { board } = await chrome.storage.local.get('board');
    Object.assign(board.settings, values);
    await chrome.storage.local.set({ ...(data && { backgroundImage: data }), board: { ...board, by: 'test' } });
  }, [settings, image]);
  await p.waitForTimeout(350);
};
const picture = (color) => p.evaluate((c) => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 400, height: 250 });
  const context = canvas.getContext('2d');
  context.fillStyle = c;
  context.fillRect(0, 0, 400, 250);
  return canvas.toDataURL('image/png');
}, color);
const hue = async () => Number(/oklch\(0\.5 \S+ (\S+)\)/.exec(await vars())?.[1] ?? NaN);

await step('automatic', async () => {
  const usual = await vars();
  ok(usual.includes('#12737a'), 'petrol on the default background', usual);
  await set({ background: 'color', backgroundColor: '#24405e' });
  const blue = await hue();
  ok(blue > 235 && blue < 265, 'blue on blue', String(blue));
  await set({ background: 'color', backgroundColor: '#3b3b3b' });
  ok(await vars() === usual, 'gray has no hue to follow');
  await set({ background: 'image' }, await picture('#7a3b12'));
  const brown = await hue();
  ok(brown > 40 && brown < 70, 'follows a picture', String(brown));
  await set({ background: 'image' }, await picture('#1c6b2a'));
  const green = await hue();
  ok(green > 135 && green < 160, 'and another one', String(green));
  await set({ surface: 'paper', background: 'default' });
  const paper = await vars();
  ok(paper.includes('#e0a676'), 'apricot on paper', paper);
  await set({ background: 'image' }, await picture('#3a2a7a'));
  ok(await vars() === paper, 'whatever the picture');
  await set({ surface: 'mica' });
  const violet = await hue();
  ok(violet > 270 && violet < 300, 'while mica follows it', String(violet));
  await set({ surface: 'mica' });
});

await step('choosing', async () => {
  const open = () => p.locator('#toolbar').getByRole('button', { name: 'Einstellungen' }).click();
  await open();
  const radios = dialog.locator('.accents input');
  ok(await radios.count() === 15 && await radios.first().isChecked(), 'automatic is the default', String(await radios.count()));
  const tops = new Set(await radios.evaluateAll((all) => all.slice(1).map((el) => Math.round(el.getBoundingClientRect().top))));
  ok(tops.size === 1, 'all colors in one row');
  ok(await dialog.getByRole('combobox', { name: /^Darstellung/ }).count() === 0, 'only one look');
  await dialog.getByRole('radio', { name: 'Violett' }).check();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(300);
  const violet = await vars();
  ok(violet.includes('#6e56cf'), 'applied', violet);
  await set({ background: 'color', backgroundColor: '#24405e' });
  ok(await vars() === violet, 'stays on another background');
  const other = await ctx.newPage();
  await other.goto(`chrome-extension://${await p.evaluate(() => chrome.runtime.id)}/popup.html`);
  ok(await vars(other) === violet, 'the popup follows');
  await other.close();
  await home.hover();
  await home.getByRole('button', { name: 'Widget einstellen' }).click();
  await dialog.waitFor();
  ok(await dialog.getByRole('radio').count() === 0, 'widgets have no color of their own');
  await p.keyboard.press('Escape');
});

await step('tints the widgets a little', async () => {
  const panel = () => p.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.background = 'var(--panel)';
    const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
    context.fillStyle = getComputedStyle(probe).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    probe.remove();
    return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
  });
  for (const colorScheme of ['light', 'dark']) {
    await p.emulateMedia({ colorScheme });
    await set({ accent: 'red', surface: 'mica' });
    const red = await panel();
    await set({ accent: 'blue' });
    const blue = await panel();
    ok(red[0] > red[2] + 3 && blue[2] > blue[0] + 3 && Math.max(...red) - Math.min(...red) < 40, `follows the accent, ${colorScheme}`, `${red} / ${blue}`);
  }
  await set({ surface: 'paper', background: 'default', accent: 'red' });
  const paper = (await panel()).join();
  await set({ accent: 'blue' });
  ok((await panel()).join() === paper, 'paper keeps its own');
  await set({ surface: 'mica' });
});

await step('tint of its own', async () => {
  const tint = () => p.evaluate(() => document.documentElement.style.getPropertyValue('--tint'));
  await set({ accent: 'apricot', surface: 'mica', tint: undefined });
  ok(await tint() === (await vars()).split('|')[1], 'like the accent by default');
  await p.locator('#toolbar').getByRole('button', { name: 'Einstellungen' }).click();
  const button = dialog.locator('.with-tint .color-button');
  const palette = dialog.locator('.color-palette:popover-open');
  ok(await button.getAttribute('aria-label') === 'Tönung der Widgets: Wie die Akzentfarbe', 'says what it is for', await button.getAttribute('aria-label'));
  const height = (await dialog.boundingBox()).height;
  await button.click();
  await palette.waitFor();
  ok(await palette.getByRole('radio').count() === 15 && await palette.getByRole('radio').first().isChecked(), 'all colors and the accent', String(await palette.getByRole('radio').count()));
  const [box, outer] = [await palette.boundingBox(), p.viewportSize()];
  ok(box.x >= 0 && box.x + box.width <= outer.width && box.y + box.height <= outer.height, 'inside the window');
  await palette.getByRole('radio', { name: 'Violett' }).click();
  await p.waitForTimeout(250);
  ok(await tint() === '#6e56cf' && (await vars()).includes('#e0a676') && await palette.count() === 0, 'shown at once, buttons keep the accent', await tint());
  await button.click();
  await palette.getByText('Wie die Akzentfarbe').click();
  await p.waitForTimeout(250);
  ok(await tint() !== '#6e56cf' && await palette.count() === 0, 'and back by clicking the text');
  await button.click();
  const none = palette.getByRole('radio', { name: 'Keine Tönung' });
  ok(await palette.getByRole('radio').nth(1).getAttribute('aria-label') === 'Keine Tönung' && await palette.getByRole('radio', { name: 'Grau' }).count() === 0
    && await palette.getByText('Keine Tönung').count() === 0, 'no tint is the first color, in place of gray');
  await none.hover();
  ok(await p.locator('.tooltip', { hasText: 'Keine Tönung' }).waitFor({ timeout: 3000 }).then(() => true, () => false), 'its name is a tooltip');
  await none.click();
  await p.waitForTimeout(250);
  const shades = await p.evaluate(() => ['light', 'dark'].map((scheme) => {
    const probe = document.body.appendChild(Object.assign(document.createElement('i'), { style: `color-scheme: ${scheme}; color: var(--panel)` }));
    const c = new OffscreenCanvas(1, 1).getContext('2d');
    c.fillStyle = getComputedStyle(probe).color;
    c.fillRect(0, 0, 1, 1);
    probe.remove();
    const rgb = [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
    return Math.max(...rgb) - Math.min(...rgb);
  }));
  ok(shades.every((x) => x <= 1) && (await vars()).includes('#e0a676'), 'no tint: neutral widgets, buttons keep the accent', shades.join());
  ok(await button.getAttribute('aria-label') === 'Tönung der Widgets: Keine Tönung', 'named on the button');
  await button.click();
  await palette.getByRole('radio', { name: 'Blau' }).click();
  await dialog.getByLabel('Hintergrund der Widgets').selectOption('paper');
  ok(!await button.isVisible(), 'not for paper');
  await dialog.getByLabel('Hintergrund der Widgets').selectOption('mica');
  ok((await dialog.boundingBox()).height === height, 'the dialog keeps its height');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(300);
  await p.reload();
  await p.locator('.widget').first().waitFor();
  await p.waitForTimeout(400);
  ok(await tint() === '#0076d4' && (await vars()).includes('#e0a676'), 'stays after saving', await tint());
  await set({ tint: 'accent' });
});

await step('readable', async () => {
  const names = await p.evaluate(async () => Object.keys((await import(chrome.runtime.getURL('/lib/accent.js'))).ACCENTS));
  /** Contrast of the accent on a widget and of the text on a button. The widget lies on the least favorable background. */
  const ratios = () => p.evaluate(() => {
    const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    const probe = document.body.appendChild(document.createElement('i'));
    const css = (value) => { probe.style.color = value; return getComputedStyle(probe).color; };
    const luminance = (...layers) => {
      for (const layer of layers) { context.fillStyle = layer; context.fillRect(0, 0, 1, 1); }
      const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    const widget = dark ? ['#4b4b4b', css('color-mix(in srgb, var(--panel) 40%, rgb(255 255 255 / .035))')] : ['#000', css('color-mix(in srgb, var(--panel) 83.2%, transparent)')];
    const result = [ratio(luminance(css('var(--accent)')), luminance(...widget)), ratio(luminance(css('var(--on-accent)')), luminance(css('var(--accent-fill)')))];
    probe.remove();
    return result;
  });
  for (const colorScheme of ['light', 'dark']) {
    await p.emulateMedia({ colorScheme });
    const bad = [];
    const check = async (name) => {
      const [text, button] = await ratios();
      if (text < 4.5 || button < 4.45) bad.push(`${name} ${text.toFixed(1)} ${button.toFixed(1)}`);
    };
    for (const accent of names) { await set({ accent }); await check(accent); }
    // Every accent on widgets tinted with any other color, set directly as this is a lot
    for (const accent of names) {
      for (const tint of names) {
        await p.evaluate(async ([a, b]) => {
          const { accentStyle } = await import(chrome.runtime.getURL('/lib/accent.js'));
          for (const [name, value] of Object.entries(accentStyle(a, '', 'mica', b))) document.documentElement.style.setProperty(name, value);
        }, [accent, tint]);
        await check(`${accent} on ${tint}`);
      }
    }
    for (let h = 0; h < 360; h += 30) {
      const backgroundColor = await p.evaluate((x) => {
        const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
        context.fillStyle = `oklch(0.55 0.12 ${x})`;
        context.fillRect(0, 0, 1, 1);
        return `#${[...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      }, h);
      await set({ accent: 'auto', background: 'color', backgroundColor });
      await check(`automatic ${h}`);
    }
    ok(!bad.length, `every accent, ${colorScheme}`, bad.join(', '));
  }
});

await step('checkboxes', async () => {
  const r = await p.evaluate(() => {
    const box = Object.assign(document.createElement('input'), { type: 'checkbox' });
    document.querySelector('.widget-body').append(box);
    const paint = () => { const { appearance, backgroundColor } = getComputedStyle(box); return { appearance, backgroundColor, mark: getComputedStyle(box, '::before').content }; };
    const off = paint();
    box.checked = true;
    const on = paint();
    const probe = document.createElement('i');
    probe.style.color = 'var(--accent-fill)';
    document.body.append(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    box.remove();
    return { off, on, accent };
  });
  ok(r.off.appearance === 'none' && r.off.mark === 'none' && r.on.mark !== 'none' && r.on.backgroundColor === r.accent, 'take the accent color', JSON.stringify(r));
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
