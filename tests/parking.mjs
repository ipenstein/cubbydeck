import http from 'node:http';
import { start, ok, step, overlaps } from './helpers.mjs';

const web = http.createServer((request, response) => {
  response.setHeader('content-type', 'text/html; charset=utf-8');
  response.end(`<title>Seite ${request.url.slice(1)}</title>`);
});
await new Promise((resolve) => web.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${web.address().port}`;

const { ctx, p, errors } = await start('parking', true, { grantOptional: true });
const widget = p.locator('.type-parking');
const dialog = p.locator('dialog[open]');
const session = widget.locator('.session');
const toast = (name) => p.locator('.toasts').getByRole('button', { name, exact: true }).last();
const wait = (ms = 400) => p.waitForTimeout(ms);
const press = async (name, scope = widget) => {
  await scope.getByRole('button', { name, exact: true }).click();
  await wait();
};
const openPages = async (...names) => {
  const pages = [];
  for (const name of names) {
    const page = await ctx.newPage();
    await page.goto(`${base}/${name}`);
    pages.push(page);
  }
  await p.bringToFront();
  await wait(500);
  return pages;
};
/** Open web pages of this window with their groups. */
const openTabs = () =>
  p.evaluate(async () => {
    const tabs = (await chrome.tabs.query({ currentWindow: true })).filter((x) => (x.url || x.pendingUrl).startsWith('http'));
    return Promise.all(
      tabs.map(async (x) => {
        const group = x.groupId === -1 ? null : await chrome.tabGroups.get(x.groupId);
        return `${new URL(x.url || x.pendingUrl).pathname}${group ? ` [${group.title}, ${group.color}]` : ''}`;
      }),
    );
  });
const same = async (expected, name) => {
  const now = JSON.stringify(await openTabs());
  ok(now === JSON.stringify(expected), name, now);
};

await step('park and open again', async () => {
  await p.getByRole('button', { name: 'Widget hinzufügen' }).click();
  await p.locator('#add-menu').getByRole('button', { name: 'Tab-Parkplatz', exact: true }).click();
  await wait();
  ok(await widget.getByText('Keine offenen Tabs zum Parken.').isVisible() && await widget.locator('.parking-top button').count() === 0, 'nothing to park');
  await openPages('a', 'b', 'c', 'fest');
  await p.evaluate(async () => {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    const by = (end) => tabs.find((x) => x.url.endsWith(end));
    await chrome.tabs.update(by('/fest').id, { pinned: true });
    const groupId = await chrome.tabs.group({ tabIds: [by('/a').id, by('/b').id] });
    await chrome.tabGroups.update(groupId, { title: 'Plan', color: 'blue' });
  });
  await wait();
  await press('3 Tabs parken');
  await same(['/fest'], 'closes all but the pinned tab');
  ok((await session.count()) === 1 && (await session.locator('li').count()) === 3, 'one session with three tabs');
  ok(await session.getByText('Plan', { exact: true }).isVisible(), 'keeps the group');
  ok(!p.isClosed(), 'start page stays');
  await p.reload();
  await wait(600);
  ok((await session.locator('li').count()) === 3, 'survives a reload');
  await press('Alle wieder öffnen');
  await wait(600);
  await same(['/fest', '/a [Plan, blue]', '/b [Plan, blue]', '/c'], 'everything is back with its group');
  ok((await session.count()) === 0, 'and off the list');
  await toast('Eintrag behalten').click();
  await wait();
  ok((await session.locator('li').count()) === 3, 'unless it is to be kept');
});

await step('undo', async () => {
  await press('Sitzung löschen');
  ok((await session.count()) === 0, 'deleted');
  await toast('Rückgängig').click();
  await wait();
  ok((await session.locator('li').count()) === 3, 'back again');
  await press('Sitzung löschen');
  await press('3 Tabs parken');
  await toast('Rückgängig').click();
  await wait(700);
  await same(['/fest', '/a [Plan, blue]', '/b [Plan, blue]', '/c'], 'undoing the parking opens the tabs');
  ok((await session.count()) === 0, 'and removes the session');
});

await step('choose', async () => {
  await press('Auswählen …');
  await dialog.getByRole('button', { name: 'Keine', exact: true }).click();
  await press('Parken', dialog);
  ok(await dialog.getByText('mindestens einen Tab').isVisible(), 'needs a tab');
  await dialog.getByLabel('Seite c').check();
  await dialog.getByLabel('Seite a').check();
  await dialog.getByLabel('Name').fill('Recherche');
  await press('Parken', dialog);
  await same(['/fest', '/b [Plan, blue]'], 'closes only the chosen ones');
  ok(await session.getByText('Recherche').isVisible(), 'with a name');
});

await step('single tabs', async () => {
  const [page] = await Promise.all([ctx.waitForEvent('page'), session.getByText('Seite c').click()]);
  await page.waitForLoadState();
  await wait();
  ok(page.url().endsWith('/c'), 'a click opens it');
  await p.bringToFront();
  ok((await session.locator('li').count()) === 1, 'and takes it off the list');
  await toast('Eintrag behalten').click();
  await wait();
  ok((await session.locator('li').count()) === 2, 'or not');
  const [second] = await Promise.all([ctx.waitForEvent('page'), session.getByText('Seite c').click({ modifiers: ['Control'] })]);
  await wait();
  ok((await session.locator('li').count()) === 2, 'Ctrl keeps the entry');
  await second.close();
  await session.locator('li', { hasText: 'Seite a' }).hover();
  await session.locator('li', { hasText: 'Seite a' }).getByRole('button', { name: 'Vom Parkplatz entfernen' }).click();
  await wait();
  ok((await session.locator('li').count()) === 1, 'remove');
  await press('Sitzung umbenennen');
  await dialog.getByLabel('Name').fill('Neu');
  await press('Speichern', dialog);
  ok(await session.getByText('Neu', { exact: true }).isVisible(), 'rename');
  ok((await overlaps(p)) === 0, 'no overlaps');
});

await step('if saving fails', async () => {
  const before = await openTabs();
  await p.evaluate(() => {
    const { local } = chrome.storage;
    const set = local.set.bind(local);
    local.set = (items) => (Object.keys(items).some((k) => k.startsWith('data:')) ? Promise.reject(new Error('voll')) : set(items));
  });
  await widget.locator('.parking-top .primary').click();
  await wait();
  await same(before, 'no tab is closed');
  ok(await p.getByText('Das hat nicht geklappt').isVisible(), 'and it says so');
});

ok(!errors.filter((e) => !e.includes('voll')).length, 'no errors', JSON.stringify(errors));
await ctx.close();
web.close();
