import http from 'node:http';
import { start, ok, step, overlaps } from './helpers.mjs';

const HOUR = 3600000;
const now = Date.now();
const rfc = (ago) => new Date(now - ago).toUTCString();
const iso = (ago) => new Date(now - ago).toISOString();
let requests = [];
let broken = false;
let rss = () => `<?xml version="1.0"?><rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>Technik &amp; Co</title><link>/</link>
<item><title>Zweiter &lt;b&gt;Beitrag&lt;/b&gt; &amp;amp; mehr</title><link>/zwei</link><pubDate>${rfc(2 * HOUR)}</pubDate></item>
<item><title><![CDATA[Fünfter <img src=x onerror=alert(1)>]]></title><link>/fuenf</link><pubDate>${rfc(5 * HOUR)}</pubDate></item>
<item><title>Böse</title><link>javascript:alert(1)</link></item>
<item><title>Ohne Datum</title><guid>http://127.0.0.1/guid</guid></item></channel></rss>`;
const atom = () => `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Atomblog</title>
<entry><title type="html">Erster &amp;ndash; neu</title><link rel="self" href="/api/1"/><link rel="alternate" href="/eins"/><updated>${iso(HOUR)}</updated></entry>
<entry><title>Dritter</title><link href="/drei"/><published>${iso(3 * HOUR)}</published><updated>${iso(0)}</updated></entry></feed>`;
const rdf = `<?xml version="1.0" encoding="ISO-8859-1"?><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
<channel><title>Alt</title></channel><item><title>Grüße aus Köln</title><link>http://127.0.0.1/alt</link><dc:date>${iso(4 * HOUR)}</dc:date></item></rdf:RDF>`;

const web = http.createServer((request, response) => {
  requests.push(request.url);
  const send = (type, body, status = 200) => {
    response.writeHead(status, { 'content-type': type });
    response.end(body);
  };
  if (broken) return send('text/plain', 'kaputt', 500);
  if (request.url === '/nachrichten.xml') return send('application/rss+xml; charset=utf-8', rss());
  if (request.url === '/blog-eintraege.xml') return send('application/atom+xml', atom());
  if (request.url === '/rdf') return send('text/xml', Buffer.from(rdf, 'latin1'));
  if (request.url === '/blog') return send('text/html', '<title>Blog</title><link rel="alternate" type="application/atom+xml" href="/blog-eintraege.xml"><p>Hallo');
  if (request.url === '/versteckt') return send('text/html', '<title>Blog</title><a href="/x">x</a><a href="/service/rss-uebersicht">RSS</a><a href="/daten/news.rdf">Feed</a>');
  if (request.url === '/daten/news.rdf') return send('text/xml', Buffer.from(rdf, 'latin1'));
  if (request.url === '/leer') return send('text/html', '<title>Nichts</title>');
  return send('text/html', `<title>${request.url}</title>`, request.url === '/fehlt' ? 404 : 200);
});
await new Promise((resolve) => web.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${web.address().port}`;

const { ctx, p, errors } = await start('feeds', true, { grantOptional: true });
const widget = p.locator('.type-feeds');
const dialog = p.locator('dialog[open]');
const titles = () => widget.locator('.feed-title').allTextContents();
const press = async (name, scope = widget) => {
  await scope.getByRole('button', { name, exact: true }).first().click();
  await p.waitForTimeout(500);
};
const add = async (address) => {
  await press('Quelle hinzufügen');
  await dialog.getByLabel('Adresse').fill(address);
  await press('Hinzufügen', dialog);
};
const same = async (expected, name) => ok(JSON.stringify(await titles()) === JSON.stringify(expected), name, JSON.stringify(await titles()));

await step('add', async () => {
  await p.getByRole('button', { name: 'Widget hinzufügen' }).click();
  await p.locator('#add-menu').getByRole('button', { name: 'Feeds', exact: true }).click();
  await p.waitForTimeout(300);
  await add(`${base}/leer`);
  ok(await dialog.getByText('kein RSS- oder Atom-Feed').isVisible(), 'page without a feed');
  await dialog.getByLabel('Adresse').fill(`${base}/fehlt`);
  await press('Hinzufügen', dialog);
  ok(await dialog.getByText('Diese Adresse gibt es nicht').isVisible(), 'missing page');
  await dialog.getByLabel('Adresse').fill(`${base}/nachrichten.xml`);
  await press('Hinzufügen', dialog);
  await same(['Zweiter Beitrag & mehr', 'Fünfter', 'Ohne Datum'], 'RSS: plain titles, no scripts');
  const links = await widget.locator('.feed-item').evaluateAll((els) => els.map((el) => new URL(el.href).pathname));
  ok(links.join() === '/zwei,/fuenf,/guid', 'links', links.join());
  await add(`${base}/blog`);
  await same(['Erster – neu', 'Zweiter Beitrag & mehr', 'Dritter', 'Fünfter', 'Ohne Datum'], 'finds the feed of a page and sorts by time');
  ok((await widget.locator('.feed-item').first().getAttribute('href')) === `${base}/eins`, 'Atom: takes the right link');
  await add(`${base}/rdf`);
  ok((await titles())[3] === 'Grüße aus Köln', 'RSS 1.0 in another encoding', (await titles())[3]);
  ok((await widget.locator('.feed-meta').first().textContent()).startsWith('Atomblog · vor 1 S'), 'source and age', await widget.locator('.feed-meta').first().textContent());
  await add(`${base}/blog-eintraege.xml`);
  ok(await dialog.getByText('„Atomblog“ ist schon dabei').isVisible(), 'not twice');
  await press('Abbrechen', dialog);
  ok((await overlaps(p)) === 0, 'no overlaps');
});

await step('loading', async () => {
  requests = [];
  await p.reload();
  await p.waitForTimeout(700);
  ok(requests.length === 0 && (await titles()).length === 6, 'a new tab asks nobody', requests.join());
  const original = rss;
  rss = () => original().replace('<item>', `<item><title>Eilmeldung</title><link>/eil</link><pubDate>${rfc(-HOUR)}</pubDate></item><item>`);
  await press('Jetzt aktualisieren');
  ok((await titles())[0] === 'Eilmeldung' && requests.length === 3, 'refresh', JSON.stringify([await titles(), requests]));
  broken = true;
  await press('Jetzt aktualisieren');
  ok((await titles()).length === 7 && (await widget.locator('.feed-error').count()) === 3, 'keeps entries if the sites are down');
  broken = false;
  await press('Jetzt aktualisieren');
  ok((await widget.locator('.feed-error').count()) === 0, 'and recovers');
});

await step('reading', async () => {
  const [page] = await Promise.all([ctx.waitForEvent('page'), widget.getByText('Dritter').click()]);
  await page.waitForLoadState();
  ok(page.url() === `${base}/drei`, 'opens in a new tab');
  await page.close();
  await p.reload();
  await p.waitForTimeout(500);
  ok((await widget.locator('.read .feed-title').allTextContents()).join() === 'Dritter', 'read entries are dimmed');
});

await step('looking for the feed', async () => {
  const found = await p.evaluate(async (address) => {
    const { discover, shortName } = await import(chrome.runtime.getURL('/lib/feeds.js'));
    return { feed: await discover(address), names: ['Seite - das Beste aus aller Welt', 'A | B', 'Blog'].map(shortName) };
  }, `${base}/versteckt`);
  ok(found.feed.url === `${base}/daten/news.rdf` && found.feed.title === 'Alt', 'follows links on the page', JSON.stringify(found.feed));
  ok(found.names.join() === 'Seite,A | B,Blog', 'short names', found.names.join());
});

await step('manage', async () => {
  await press('Quellen verwalten');
  await dialog.locator('input').first().fill('Mein Blog');
  await dialog.getByRole('button', { name: 'Atomblog entfernen' }).click();
  await press('Speichern', dialog);
  const sources = new Set((await widget.locator('.feed-meta').allTextContents()).map((x) => x.split(' · ')[0]));
  ok([...sources].sort().join() === 'Alt,Mein Blog', 'rename and remove', [...sources].join());
  await widget.getByRole('button', { name: 'Widget einstellen' }).click();
  await dialog.getByLabel('Anordnung').selectOption('source');
  await dialog.getByLabel('Einträge (').fill('3');
  await press('Speichern', dialog);
  ok((await widget.locator('.feed-source').allTextContents()).join() === 'Mein Blog,Alt' && (await titles()).length === 4, 'separated by source', JSON.stringify(await titles()));
});

ok(!errors.filter((e) => !/status of (404|500)/.test(e)).length, 'no errors', JSON.stringify(errors));
await ctx.close();
web.closeAllConnections();
web.close();
