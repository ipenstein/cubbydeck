import { start, ok, step, colsOf, overlaps } from './helpers.mjs';
const { ctx, p, errors } = await start('v', true, { welcome: true });
const J = JSON.stringify;
const W = p.locator('.type-welcome');
const d = p.locator('dialog');
await step('new install', async () => {
  ok((await colsOf(p))[1].join() === 'Willkommen', 'on a new board', J(await colsOf(p)));
  ok(
    (await W.locator('li').count()) === 5 &&
      !(await W.textContent()).includes('**') &&
      !(await W.textContent()).includes('welcome'),
    '5 tips, texts complete',
  );
  ok(
    (await W.getByText('Fußzeile auf der Seite „Neuer Tab“ ausblenden').isVisible()) &&
      (await W.getByText('Fußzeile auf der Seite „Neuer Tab“ anzeigen').isVisible()),
    'both ways exactly as in Chrome',
  );
  ok((await overlaps(p)) === 0, 'no overlaps');
});
await step('check off', async () => {
  const c = W.getByRole('checkbox', { name: 'Board anpassen' });
  await c.focus();
  await p.keyboard.press('Space');
  await p.waitForTimeout(150);
  ok((await c.isChecked()) && !(await W.getByText('Ziehe Widgets').isVisible()), 'text folds away');
  ok((await p.evaluate(() => document.activeElement.dataset.tipId)) === 'arrange', 'focus kept');
  await p.reload();
  await p.waitForTimeout(500);
  ok(await c.isChecked(), 'survives reload');
  for (const x of await W.getByRole('checkbox').all()) await x.check();
  await p.waitForTimeout(150);
  ok(await W.getByText('Alles erledigt').isVisible(), 'all done');
  await c.uncheck();
  ok(await W.getByText('Ziehe Widgets').isVisible(), 'back again');
});
await step('buttons', async () => {
  for (const n of ['Lesezeichen hinzufügen', 'Beim Browserstart anzeigen', 'Sicherung anlegen'])
    await W.getByRole('checkbox', { name: n }).uncheck();
  await W.getByRole('button', { name: 'Sicherung öffnen', exact: true }).click();
  await d.waitFor();
  ok(await d.getByText('Exportieren').isVisible(), 'opens the right tab');
  await p.keyboard.press('Escape');
  for (const [n, u] of [
    ['Chrome-Einstellung öffnen', 'chrome://settings/onStartup'],
    ['Tastenkürzel ansehen', 'chrome://extensions/shortcuts'],
  ]) {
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
