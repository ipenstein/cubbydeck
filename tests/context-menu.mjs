import { start, ok, step, colsOf, overlaps } from './helpers.mjs';

const { ctx, p, errors } = await start('context-menu');
const menu = p.locator('#context-menu');
const rightClick = async (x, y) => {
  await p.mouse.click(x, y, { button: 'right' });
  await p.waitForTimeout(150);
};
const pick = async (name) => {
  await menu.getByRole('button', { name, exact: true }).click();
  await p.waitForTimeout(300);
};

await step('open and close', async () => {
  await rightClick(700, 800);
  ok(await menu.isVisible(), 'opens on the background');
  const box = await menu.boundingBox();
  ok(box.x === 700 && box.y + box.height <= 900, 'at the pointer and inside the window', JSON.stringify(box));
  await p.keyboard.press('Escape');
  ok(!(await menu.isVisible()), 'Escape closes');
  await rightClick(1490, 890);
  const corner = await menu.boundingBox();
  ok(corner.x + corner.width <= 1500 && corner.y + corner.height <= 900, 'fits into the corner', JSON.stringify(corner));
  await p.mouse.click(300, 850);
  ok(!(await menu.isVisible()), 'a click elsewhere closes');
  await rightClick(100, 120);
  ok(!(await menu.isVisible()), 'widgets keep the menu of the browser');
});

await step('everywhere around the widgets', async () => {
  for (const [name, x, y] of [
    ['above the widgets', 700, 30],
    ['at the very top', 700, 3],
    ['left edge', 5, 400],
    ['between columns', 504, 300],
    ['right edge', 1495, 300],
    ['at the bottom', 700, 895],
  ]) {
    await rightClick(x, y);
    ok(await menu.isVisible(), name);
    await p.keyboard.press('Escape');
  }
  const plus = await p.locator('[popovertarget=add-menu]').boundingBox();
  await rightClick(plus.x + 10, plus.y + 10);
  ok(!(await menu.isVisible()), 'not on the buttons');
  await p.keyboard.press('Escape');
  await rightClick(700, 30);
  await pick('Uhr');
  ok((await colsOf(p))[1][0] === 'Uhr', 'a click above puts the widget on top', JSON.stringify(await colsOf(p)));
  await p.evaluate(async () => {
    const { board } = await chrome.storage.local.get('board');
    const [id] = board.profiles[0].layouts[3].filter((o) => o.col === 1).map((o) => o.id);
    delete board.widgets[id];
    await chrome.storage.local.set({ board: { ...board, by: 'test' } });
  });
  await p.waitForTimeout(200);
});

await step('add', async () => {
  await rightClick(1200, 700);
  await pick('Uhr');
  ok((await colsOf(p))[2].at(-1) === 'Uhr', 'below the others in the clicked column', JSON.stringify(await colsOf(p)));
  const below = async (type) => {
    const box = await p.locator(`.type-${type}`).first().boundingBox();
    return box.y + box.height + 9;
  };
  await rightClick(200, await below('clock'));
  await pick('Suche');
  ok((await colsOf(p))[0][1] === 'Suche', 'between two widgets', JSON.stringify(await colsOf(p)));
  await rightClick(200, await below('notes'));
  ok(await menu.isVisible(), 'also on the handles in the gaps');
  await p.keyboard.press('Escape');
  await rightClick(700, 850);
  await pick('Lesezeichen');
  await p.locator('dialog[open]').getByRole('combobox', { name: /^Ordner/ }).selectOption({ index: 1 });
  await p.locator('dialog[open]').getByRole('button', { name: 'Hinzufügen' }).click();
  await p.waitForTimeout(300);
  ok((await colsOf(p))[1].length === 4, 'also with a form in between', JSON.stringify(await colsOf(p)));
  ok((await overlaps(p)) === 0, 'no overlaps');
});

await step('keyboard and settings', async () => {
  await rightClick(1200, 890);
  await p.keyboard.press('ArrowUp');
  ok((await p.evaluate(() => document.activeElement.textContent)) === 'Einstellungen', 'arrow keys wrap around');
  await p.keyboard.press('Enter');
  await p.locator('dialog[open]').waitFor();
  ok(await p.locator('dialog[open]').getByText('Farbschema', { exact: true }).isVisible(), 'opens the settings');
  await rightClick(20, 20);
  ok(!(await menu.isVisible()), 'not behind a dialog');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
