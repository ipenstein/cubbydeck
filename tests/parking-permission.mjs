import { start, ok, step } from './helpers.mjs';

const { ctx, p, errors } = await start('parking-permission');
const widget = p.locator('.type-parking');

await step('without access', async () => {
  await p.getByRole('button', { name: 'Widget hinzufügen' }).click();
  await p.locator('#add-menu').getByRole('button', { name: 'Tab-Parkplatz', exact: true }).click();
  await p.waitForTimeout(300);
  ok(await widget.getByText('braucht CubbyDeck Zugriff').isVisible(), 'explains what it is for');
  ok((await widget.locator('.parking-top button').count()) === 1, 'nothing can be parked yet');
  await p.evaluate(() => {
    chrome.permissions.request = (wanted) => {
      window.asked = { wanted, active: navigator.userActivation.isActive };
      return Promise.resolve(false);
    };
  });
  await widget.getByRole('button', { name: 'Zugriff erlauben' }).click();
  await p.waitForTimeout(200);
  const asked = await p.evaluate(() => window.asked);
  ok(asked?.active && asked.wanted.permissions.join() === 'tabs,tabGroups', 'asks in the click', JSON.stringify(asked));
  ok(await p.getByText('Ohne Zugriff lassen sich keine Tabs parken').isVisible(), 'a refusal is fine');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
