import { start, ok, step, colsOf, overlaps } from './helpers.mjs';
const { ctx, p, errors } = await start('v', true, { welcome: true });
const J = JSON.stringify;
const W = p.locator('.type-welcome');
const d = p.locator('dialog[open]');
const head = (name) => W.locator('.welcome-head', { hasText: name });
const box = (name) => W.getByRole('checkbox', { name });
const opened = async () => (await W.locator('.welcome-head[aria-expanded=true]').allTextContents()).join();
const settle = () => p.waitForTimeout(350);
await step('new install', async () => {
  ok((await colsOf(p))[1].join() === 'Willkommen', 'on a new board', J(await colsOf(p)));
  ok(
    (await W.locator('li').count()) === 6 &&
      !(await W.textContent()).includes('**') &&
      !(await W.textContent()).includes('welcome'),
    '6 tips, texts complete',
  );
  ok(await opened() === 'Lesezeichen hinzufügen', 'the first one is open', await opened());
  ok((await overlaps(p)) === 0, 'no overlaps');
});
await step('checkbox', async () => {
  const input = box('Board anpassen');
  const { x, y, height } = await input.boundingBox();
  const before = await opened();
  await p.mouse.click(x - 6, y + height + 6);
  ok((await input.isChecked()) && (await opened()) === before, 'can be hit next to it, without opening the text');
  await p.mouse.click(x - 6, y + height + 6);
  ok(!(await input.isChecked()), 'and cleared');
  if ((await opened()) !== before) await head('Lesezeichen hinzufügen').click();
  await settle();
});
await step('open and close', async () => {
  await head('Leiste am unteren Rand ausblenden').click();
  const heights = [];
  for (let i = 0; i < 12; i++) {
    heights.push((await W.boundingBox()).height);
    await p.waitForTimeout(25);
  }
  ok(new Set(heights.map(Math.round)).size > 3, 'animated', J(heights));
  await settle();
  ok(await opened() === 'Leiste am unteren Rand ausblenden', 'only one at a time', await opened());
  ok(
    (await W.getByText('Fußzeile auf der Seite „Neuer Tab“ ausblenden').isVisible()) &&
      (await W.getByText('Fußzeile auf der Seite „Neuer Tab“ anzeigen').isVisible()),
    'both ways exactly as in Chrome',
  );
  await head('Leiste am unteren Rand ausblenden').click();
  await settle();
  ok(await opened() === '' && !(await W.getByText('Klicke auf einer Webseite').isVisible()), 'all closed');
  ok(!(await W.getByRole('button', { name: 'Tastenkürzel ansehen' }).count()), 'closed texts are out of reach');
  await head('Lesezeichen hinzufügen').click();
  await settle();
  ok((await overlaps(p)) === 0, 'no overlaps');
});
await step('check off', async () => {
  const c = box('Lesezeichen hinzufügen');
  await c.focus();
  await p.keyboard.press('Space');
  await settle();
  ok((await c.isChecked()) && await opened() === 'Board anpassen', 'closes and opens the next', await opened());
  ok((await p.evaluate(() => document.activeElement.getAttribute('aria-label'))) === 'Lesezeichen hinzufügen', 'focus kept');
  await box('Beim Browserstart anzeigen').check();
  await settle();
  ok(await opened() === 'Board anpassen', 'checking another one leaves it open', await opened());
  await box('Board anpassen').check();
  await box('Schnell etwas finden').check();
  await box('Leiste am unteren Rand ausblenden').check();
  await settle();
  ok(await opened() === 'Sicherung anlegen', 'skips what is done', await opened());
  await p.reload();
  await p.waitForTimeout(500);
  ok(await c.isChecked() && await opened() === 'Sicherung anlegen', 'survives reload', await opened());
  await box('Sicherung anlegen').check();
  await settle();
  ok(await W.getByText('Alles erledigt').isVisible() && await opened() === '', 'all done, all closed');
  await box('Board anpassen').uncheck();
  await settle();
  ok(await W.getByText('Ziehe Widgets').isVisible(), 'unchecking opens it again');
});
await step('buttons', async () => {
  await head('Sicherung anlegen').click();
  await W.getByRole('button', { name: 'Sicherung öffnen', exact: true }).click();
  await d.waitFor();
  ok(await d.getByText('Exportieren').isVisible(), 'opens the right tab');
  await p.keyboard.press('Escape');
  for (const [title, n, u] of [
    ['Beim Browserstart anzeigen', 'Chrome-Einstellung öffnen', 'chrome://settings/onStartup'],
    ['Lesezeichen hinzufügen', 'Tastenkürzel ansehen', 'chrome://extensions/shortcuts'],
  ]) {
    await head(title).click();
    const [q] = await Promise.all([ctx.waitForEvent('page'), W.getByRole('button', { name: n }).click()]);
    await q.waitForTimeout(500);
    ok(q.url().toLowerCase() === u.toLowerCase(), u, q.url());
    await q.close();
  }
});
await step('remove and add', async () => {
  await W.getByRole('button', { name: 'Widget entfernen' }).click();
  await p.waitForTimeout(250);
  await p.reload();
  await p.waitForTimeout(400);
  ok((await W.count()) === 0, 'stays away');
  await p.getByRole('button', { name: 'Widget hinzufügen' }).click();
  await p.locator('#add-menu').getByRole('button', { name: 'Willkommen', exact: true }).click();
  await p.waitForTimeout(300);
  ok((await W.count()) === 1, 'can be added again');
});
ok(!errors.filter((e) => !/chrome:|settings/.test(e)).length, 'no errors', J(errors));
await ctx.close();
