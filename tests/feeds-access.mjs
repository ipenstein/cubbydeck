import { start, ok, step } from './helpers.mjs';

const { ctx, p, errors } = await start('feeds-access');
const widget = p.locator('.type-feeds');
const dialog = p.locator('dialog[open]');

await step('which sites are asked for', async () => {
  const origins = await p.evaluate(async () => {
    const { originsOfSite } = await import(chrome.runtime.getURL('/lib/feeds.js'));
    return ['https://www.heise.de/rss', 'https://blog.example.co.uk/', 'http://localhost:3000/x', 'http://192.168.0.5/feed'].flatMap(originsOfSite);
  });
  ok(origins.join() === 'https://*.heise.de/*,https://*.blog.example.co.uk/*,http://localhost/*,https://localhost/*,http://192.168.0.5/*,https://192.168.0.5/*', 'only the one of the source', origins.join());
});

await step('Chrome accepts the question', async () => {
  await p.mouse.click(5, 5);
  // The dialog can't be answered here. A pattern that isn't covered by the manifest fails at once.
  const result = await p.evaluate(async () => {
    const { askAccess } = await import(chrome.runtime.getURL('/lib/feeds.js'));
    const asked = askAccess(['https://www.example.org/', 'http://127.0.0.1/']).then(() => 'answered', (e) => e.message);
    return Promise.race([asked, new Promise((resolve) => setTimeout(resolve, 800, 'waiting'))]);
  });
  ok(result === 'waiting', 'and shows it', result);
  await p.reload();
  await p.waitForTimeout(300);
});

await step('refusal', async () => {
  await p.getByRole('button', { name: 'Widget hinzufügen' }).click();
  await p.locator('#add-menu').getByRole('button', { name: 'Feeds', exact: true }).click();
  await p.waitForTimeout(300);
  await p.evaluate(() => {
    chrome.permissions.request = (wanted) => {
      window.asked = { ...wanted, active: navigator.userActivation.isActive };
      return Promise.resolve(false);
    };
  });
  await widget.getByRole('button', { name: 'Quelle hinzufügen' }).first().click();
  await dialog.getByLabel('Adresse').fill('example.org');
  await dialog.getByRole('button', { name: 'Hinzufügen' }).click();
  await p.waitForTimeout(200);
  const asked = await p.evaluate(() => window.asked);
  ok(asked?.active && asked.origins.join() === 'https://*.example.org/*', 'asks in the click', JSON.stringify(asked));
  ok(await dialog.getByText('Ohne Zugriff auf die Seite').isVisible(), 'explains why nothing happens');
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
});

await step('sources without access, e.g. after an import', async () => {
  await p.evaluate(async () => {
    const { board } = await chrome.storage.local.get('board');
    const { id } = Object.values(board.widgets).find((w) => w.type === 'feeds');
    await chrome.storage.local.set({ [`data:${id}`]: { by: 'test', value: { feeds: [{ url: 'https://example.org/feed', name: 'Beispiel' }] } } });
  });
  await p.reload();
  await p.waitForTimeout(400);
  ok(await widget.getByRole('button', { name: 'Zugriff erlauben' }).isVisible(), 'offers to allow them');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
