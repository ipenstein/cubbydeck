import { start, ok, step, overlaps } from './helpers.mjs';

const { ctx, p, errors } = await start('notes-stack');
const widget = p.locator('.type-notes');
const text = widget.locator('textarea');
const view = widget.locator('.note-view');
const closed = widget.locator('button.sheet-title');
const title = widget.getByRole('textbox', { name: 'Titel' });
const button = (name) => widget.getByRole('button', { name, exact: true });
const wait = (ms = 350) => p.waitForTimeout(ms);
const away = async () => { await p.getByRole('searchbox').focus(); await wait(); };
const id = await p.evaluate(async () => Object.values((await chrome.storage.local.get('board')).board.widgets).find((w) => w.type === 'notes').id);
const stored = (page = p) => page.evaluate(async (id) => (await import(chrome.runtime.getURL('/lib/store.js'))).getData(id), id);
const titles = async () => (await closed.allTextContents()).join();

await step('cheat sheet', async () => {
  ok(await widget.getByText('Aufgabe zum Abhaken').isVisible(), 'in an empty note');
  await text.click();
  await p.keyboard.type('E');
  ok(await widget.getByText('Aufgabe zum Abhaken').isHidden(), 'gone with the first letter');
  await p.keyboard.type('inkauf');
  await away();
  ok(await stored() === 'Einkauf', 'a single note is stored as before', JSON.stringify(await stored()));
});

const setHeader = async (on) => {
  await p.evaluate(async ([id, on]) => (await import(chrome.runtime.getURL('/lib/store.js'))).update((d) => { d.widgets[id].header = on; }), [id, on]);
  await wait();
};
await step('title of a single note', async () => {
  await setHeader(false);
  const icon = button('Titel eingeben');
  const top = () => text.evaluate((el) => el.getBoundingClientRect().top);
  const shot = () => view.evaluate((el) => el.getBoundingClientRect().top);
  ok(await title.isHidden(), 'none for a note with text');
  await widget.hover();
  await button('Einklappen').click();
  await wait();
  const names = await widget.locator('header button:visible').evaluateAll((all) => all.map((x) => x.getAttribute('aria-label')).join());
  ok(await icon.isHidden() && !/Neue Notiz|Markdown|Farbe/.test(names) && names.includes('Ausklappen'), 'no buttons for the content while it is collapsed', names);
  await button('Ausklappen').click();
  await wait();
  await widget.hover();
  const before = await shot();
  await icon.click();
  ok(await title.isVisible() && await title.evaluate((el) => el === document.activeElement) && await icon.isHidden(), 'the icon offers the field');
  await away();
  ok(await title.isHidden() && await shot() === before && await stored() === 'Einkauf', 'unused, it goes away again');
  await view.click();
  ok(await title.isHidden() && await top() === before, 'editing does not move the text');
  await p.keyboard.press('Control+A');
  await p.keyboard.press('Delete');
  await wait(450);
  await away();
  ok(await title.isVisible() && await title.getAttribute('placeholder') === 'Titel', 'an empty note offers it, too');
  const empty = await top();
  await text.click();
  await p.keyboard.type('Einkauf');
  await wait(450);
  ok(await title.isVisible() && await top() === empty, 'it stays while writing');
  await title.click();
  ok(await title.evaluate((el) => el === document.activeElement), 'and can be clicked from the text');
  await p.keyboard.type('Samstag');
  await p.keyboard.press('Enter');
  ok(await text.evaluate((el) => el === document.activeElement), 'Enter goes on to the text');
  await away();
  ok(await title.inputValue() === 'Samstag' && await title.isVisible() && (await stored()).notes?.[0].title === 'Samstag', 'title is kept', JSON.stringify(await stored()));
  await widget.hover();
  ok(await icon.isHidden(), 'no icon with a title');
  await button('Einklappen').click();
  await wait();
  ok(await icon.isHidden(), 'nor while the note is collapsed');
  await button('Ausklappen').click();
  await wait();
  await setHeader(true);
  ok(await title.isHidden() && await widget.locator('h2').textContent() === 'Samstag', 'a header shows the title instead');
  await icon.click();
  ok(await title.inputValue() === 'Samstag', 'and the icon changes it');
  await title.fill('');
  await away();
  ok(await title.isHidden() && await stored() === 'Einkauf', 'emptied, it is gone', JSON.stringify(await stored()));
});

await step('stack', async () => {
  await button('Neue Notiz').click();
  await p.keyboard.type('# Reise nach **Wien**');
  await p.keyboard.press('Enter');
  await p.keyboard.type('Zug buchen');
  await button('Neue Notiz').click();
  await button('Neue Notiz').click();
  ok(await closed.count() === 2, 'an empty note is not added twice', await titles());
  await p.keyboard.type('Ideen');
  await away();
  ok(await titles() === 'Einkauf,Reise nach Wien' && await view.textContent() === 'Ideen', 'titles come from the first line', await titles());
  await closed.first().click();
  await wait();
  ok(await titles() === 'Reise nach Wien,Ideen' && await view.textContent() === 'Einkauf', 'a click opens a note at the bottom', await titles());
  ok(await title.inputValue() === '' && await title.getAttribute('placeholder') === 'Titel', 'the first line is only the title of closed notes');
  await title.fill('Samstag');
  await title.press('Enter');
  ok(await text.evaluate((el) => el === document.activeElement), 'Enter goes on to the text');
  await p.keyboard.type(' Brot');
  await away();
  const { notes } = await stored();
  ok(notes.at(-1).title === 'Samstag' && notes.at(-1).text === 'Einkauf Brot', 'own title', JSON.stringify(notes));
  await p.reload();
  await view.waitFor();
  ok(await titles() === 'Reise nach Wien,Ideen' && await title.inputValue() === 'Samstag' && await overlaps(p) === 0, 'survives a reload');
});

await step('background', async () => {
  // How much of the background the widget and its header let through
  const alpha = () => widget.evaluate((el) => {
    const context = new OffscreenCanvas(1, 1).getContext('2d');
    context.fillStyle = getComputedStyle(el).getPropertyValue('--backing') || '#000';
    const probe = document.createElement('i');
    probe.style.color = 'var(--backing, #000)';
    el.append(probe);
    context.fillStyle = getComputedStyle(probe).color;
    probe.remove();
    context.fillRect(0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data[3] / 255;
  });
  ok(Math.abs(await alpha() - 0.3) < 0.02, 'a stack is like glass', String(await alpha()));
  await p.evaluate(async () => {
    const canvas = new OffscreenCanvas(40, 30);
    canvas.getContext('2d').fillRect(0, 0, 40, 30);
    const image = await new Promise(async (resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(await canvas.convertToBlob());
    });
    const s = await import(chrome.runtime.getURL('/lib/store.js'));
    await s.saveSettings({ ...s.getState().settings, surface: 'paper', background: 'image' }, { own: false, image });
  });
  await wait(600);
  const images = await widget.evaluate((el) => getComputedStyle(el).backgroundImage);
  ok(images.includes('url("data:'), 'with a blurred image on paper, too', images.slice(0, 200));
  await button('Einklappen').click();
  await wait();
  ok(await alpha() === 1, 'but not while it is collapsed', String(await alpha()));
  await button('Ausklappen').click();
  await wait();
});

await step('order', async () => {
  await button('Neue Notiz').click();
  await p.keyboard.type('vierte');
  await away();
  ok(await titles() === 'Reise nach Wien,Ideen,Samstag', 'three closed ones', await titles());
  await closed.nth(2).focus();
  await p.keyboard.press('Alt+ArrowUp');
  await wait();
  ok(await titles() === 'Reise nach Wien,Samstag,Ideen' && await closed.nth(1).evaluate((el) => el === document.activeElement), 'Alt and arrows', await titles());
  await p.keyboard.press('Alt+ArrowDown');
  await wait();
  ok(await titles() === 'Reise nach Wien,Ideen,Samstag', 'back', await titles());
  const [from, to] = [await closed.nth(2).boundingBox(), await closed.nth(0).boundingBox()];
  await p.mouse.move(from.x + 60, from.y + 12);
  await p.mouse.down();
  await p.mouse.move(to.x + 60, to.y + 12, { steps: 8 });
  await p.mouse.up();
  await wait();
  ok(await titles() === 'Samstag,Reise nach Wien,Ideen' && await view.textContent() === 'vierte', 'dragging sorts and opens nothing', await titles());
});

await step('color', async () => {
  await button('Farbe der Notiz: Ohne Farbe').click();
  await p.getByRole('radio', { name: 'Grün', exact: true }).click();
  await wait();
  ok((await stored()).notes.at(-1).color === 'green' && await widget.locator('.sheet.open.colored').count() === 1, 'colors the open note');
  const contrast = await p.evaluate(async () => {
    const { ACCENTS, swatchOf } = await import(chrome.runtime.getURL('/lib/accent.js'));
    const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    const light = (color) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const el = document.querySelector('.sheet.open');
    const probe = document.createElement('i');
    el.append(probe);
    let worst = [99, ''];
    for (const theme of ['light', 'dark']) {
      document.documentElement.dataset.theme = theme;
      for (const name of Object.keys(ACCENTS)) {
        el.style.setProperty('--note', swatchOf(name));
        const read = (value) => { probe.style.color = `var(${value})`; return light(getComputedStyle(probe).color); };
        const back = read('--panel');
        for (const [value, least] of [['--text', 7], ['--muted', 4.5]]) {
          const [a, b] = [read(value), back].sort((x, y) => y - x);
          const share = (a + 0.05) / (b + 0.05) / least;
          if (share < worst[0]) worst = [share, `${theme} ${name} ${value}`];
        }
      }
    }
    delete document.documentElement.dataset.theme;
    probe.remove();
    return worst;
  });
  ok(contrast[0] >= 1, 'text is readable on every color', contrast.join());
  await p.reload();
  await widget.locator('.sheet.open.colored').waitFor();
});

await step('quick search', async () => {
  await p.keyboard.press('Control+k');
  const box = p.getByRole('combobox', { name: 'Schnellsuche' });
  await box.fill('Zug buchen');
  await wait();
  await p.keyboard.press('Enter');
  await wait(900);
  ok((await view.textContent()).includes('Zug buchen'), 'opens a hidden note', await view.textContent());
});

await step('other tab', async () => {
  const other = await ctx.newPage();
  await other.goto('chrome://newtab/');
  await other.locator('.note-view').waitFor();
  await view.click();
  await p.keyboard.type(' schnell');
  await other.locator('.type-notes button.sheet-title', { hasText: 'Ideen' }).click();
  await other.locator('.type-notes').getByRole('button', { name: 'Neue Notiz', exact: true }).click();
  await other.keyboard.type('von nebenan');
  await other.waitForTimeout(600);
  await p.bringToFront();
  await p.keyboard.type('!');
  await away();
  const texts = (await stored()).notes.map((x) => x.text);
  ok(texts.length === 5 && texts.some((x) => x.endsWith('Zug buchen schnell!')) && texts.includes('von nebenan'), 'both keep their changes', JSON.stringify(texts));
  await other.close();
});

await step('delete', async () => {
  const before = (await stored()).notes.length;
  await button('Notiz löschen').click();
  await wait();
  ok((await stored()).notes.length === before - 1, 'one less');
  await p.getByRole('button', { name: 'Rückgängig' }).click();
  await wait();
  ok((await stored()).notes.length === before && (await view.textContent()).includes('Zug buchen'), 'undo', JSON.stringify([before, await view.textContent(), await stored()]));
  for (let i = 1; i < before; i += 1) { await button('Notiz löschen').click(); await wait(200); }
  ok(await closed.count() === 0 && await button('Notiz löschen').count() === 0, 'the last one is a normal note');
});

await step('from 1.26', async () => {
  const set = (content, markdown) => p.evaluate(async ([id, content, markdown]) => {
    const s = await import(chrome.runtime.getURL('/lib/store.js'));
    await s.setData(id, content);
    const { board } = await chrome.storage.local.get('board');
    board.widgets[id].config = { markdown };
    await chrome.storage.local.set({ board: { ...board, by: 'x' } });
  }, [id, content, markdown]);
  await set('alt und **gut**', false);
  await p.reload();
  await text.waitFor();
  ok(await text.inputValue() === 'alt und **gut**' && await button('Markdown formatieren').getAttribute('aria-pressed') === 'false', 'Markdown stays off');
  await button('Widget einstellen').click();
  ok(await p.locator('dialog[open]').getByText('Markdown formatieren').count() === 0, 'no longer a setting');
  await p.locator('dialog[open]').getByRole('button', { name: 'Speichern' }).click();
  await wait();
  ok(await text.isVisible() && await stored() === 'alt und **gut**', 'also after saving the settings');
  await set('alt und **gut**', true);
  await p.reload();
  await view.waitFor();
  ok(await view.locator('strong').textContent() === 'gut', 'or on');
});

await step('own color scheme', async () => {
  await p.emulateMedia({ colorScheme: 'light' });
  const schemes = () => widget.evaluate((el) => Object.fromEntries([['widget', el], ['header', el.querySelector('header')], ...[...el.querySelectorAll('.sheet')].map((x, i) => [`sheet${i}`, x]), ['palette', el.querySelector('.color-palette')]]
    .map(([name, x]) => [name, getComputedStyle(x).colorScheme])));
  const kept = await stored();
  await p.evaluate(async (id) => (await import(chrome.runtime.getURL('/lib/store.js'))).setData(id, { notes: ['Eins', 'Zwei'].map((text) => ({ id: text, text })) }), id);
  await p.reload();
  await view.waitFor();
  await button('Widget einstellen').click();
  await p.getByLabel('Farbschema der Notizen').selectOption({ label: 'Dunkel' });
  await p.locator('dialog[open]').getByRole('button', { name: 'Speichern' }).click();
  await wait(500);
  let now = await schemes();
  ok(now.sheet0 === 'dark' && now.sheet1 === 'dark' && [now.widget, now.header, now.palette].every((x) => x === 'light dark'), 'only the sheets of a stack', JSON.stringify(now));
  await p.evaluate(async (id) => (await import(chrome.runtime.getURL('/lib/store.js'))).setData(id, 'Allein'), id);
  await p.reload();
  await view.waitFor();
  now = await schemes();
  ok(now.widget === 'dark' && now.header === 'light dark' && now.palette === 'light dark', 'a single note with its widget, but not the header', JSON.stringify(now));
  await button('Einklappen').click();
  await wait(500);
  ok((await schemes()).widget === 'light dark', 'not while it is collapsed');
  await button('Ausklappen').click();
  await wait(500);
  await p.evaluate(async ([id, kept]) => {
    const s = await import(chrome.runtime.getURL('/lib/store.js'));
    await s.setData(id, kept);
    await s.update((d) => { d.widgets[id].config.scheme = 'board'; });
  }, [id, kept]);
  await p.reload();
  await view.waitFor();
});

await step('without a header', async () => {
  await p.evaluate(async (id) => (await import(chrome.runtime.getURL('/lib/store.js'))).update((d) => { d.widgets[id].header = false; }), id);
  await wait();
  await widget.hover();
  await button('Farbe der Notiz: Ohne Farbe').click();
  const box = await p.getByRole('radio', { name: 'Grün', exact: true }).boundingBox();
  await p.mouse.move(box.x + 10, box.y + 10, { steps: 12 });
  await wait();
  await p.mouse.down();
  await p.mouse.up();
  await wait();
  ok(await widget.evaluate((el) => el.classList.contains('colored')), 'a color can be chosen');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
