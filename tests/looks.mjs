import { start, ok, step, settingsTab } from './helpers.mjs';

const { ctx, p, errors } = await start('looks');
const dialog = p.locator('dialog[open]');
const home = p.locator('.widget', { has: p.locator('h2', { hasText: /^Home$/ }) });
const close = home.getByRole('button', { name: 'Widget entfernen' });
const away = async () => {
  await p.mouse.move(700, 5);
  await p.waitForTimeout(100);
};
const style = (locator, name) => locator.evaluate((el, n) => getComputedStyle(el)[n], name);
const choose = async (label) => {
  await p.locator('#toolbar').getByRole('button', { name: 'Einstellungen' }).click();
  await settingsTab(p, 'Widgets');
  await dialog.getByRole('combobox', { name: /^Darstellung der Widgets/ }).selectOption({ label });
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await p.waitForTimeout(300);
  await away();
};
const TRANSPARENT = 'rgba(0, 0, 0, 0)';

await step('quiet is the default', async () => {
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

await step('muted', async () => {
  await choose('Gedämpft (dezent farbige Kopfzeilen)');
  ok((await style(home.locator('header'), 'backgroundImage')).includes('gradient'), 'header color fades out');
  ok((await style(close, 'opacity')) === '0', 'icons hidden');
});

await step('strong', async () => {
  await choose('Kräftig (farbige Kopfzeilen, alle Symbole)');
  ok((await style(home.locator('header'), 'color')) === 'rgb(255, 255, 255)', 'white on color');
  ok((await style(close, 'opacity')) !== '0', 'icons always visible');
  await p.reload();
  await p.waitForSelector('.widget');
  ok((await p.locator('#board').getAttribute('data-look')) === 'strong', 'survives a reload');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
