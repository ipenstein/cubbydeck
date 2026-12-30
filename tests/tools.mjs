import { start, ok, step, overlaps } from './helpers.mjs';

const { ctx, p, errors } = await start('tools', true, { permissions: ['clipboard-read', 'clipboard-write'] });
const widget = p.locator('.type-tools');
const tab = async (name) => {
  await widget.getByRole('tab', { name, exact: true }).click();
  await p.waitForTimeout(150);
};
const press = async (name) => {
  await widget.getByRole('button', { name, exact: true }).click();
  await p.waitForTimeout(150);
};
const label = (name) => widget.getByLabel(name, { exact: true });
const clipboard = () => p.evaluate(() => navigator.clipboard.readText());
const seen = (text) => widget.getByText(text).first().isVisible();

await step('JSON', async () => {
  await p.getByRole('button', { name: 'Widget hinzufügen' }).click();
  await p.locator('#add-menu').getByRole('button', { name: 'Werkzeuge', exact: true }).click();
  await p.waitForTimeout(300);
  await label('JSON').fill('{"a":[1,2],"id":12345678901234567890}');
  await press('Formatieren');
  ok((await label('JSON').inputValue()) === '{\n  "a": [\n    1,\n    2\n  ],\n  "id": 12345678901234567890\n}', 'formats', await label('JSON').inputValue());
  await press('Verkleinern');
  await press('Kopieren');
  ok((await clipboard()) === '{"a":[1,2],"id":12345678901234567890}', 'minifies and copies', await clipboard());
  await label('JSON').fill('{"a": 1,}');
  ok(await seen('Fehler in Zeile 1, Spalte 9'), 'shows where the error is', await widget.locator('.tool-status').textContent());
  await press('Formatieren');
  ok((await label('JSON').inputValue()) === '{"a": 1,}', 'leaves invalid text alone');
});

await step('Base64', async () => {
  await tab('Base64');
  await label('Klartext').fill('Grüße');
  ok((await label('Base64').inputValue()) === 'R3LDvMOfZQ==', 'encodes while typing');
  await label('Base64').fill('SGFsbG8');
  ok((await label('Klartext').inputValue()) === 'Hallo', 'decodes while typing');
  await label('Base64').fill('/////w==');
  ok(await seen('enthält Binärdaten'), 'says if it is no text');
});

await step('JWT', async () => {
  await tab('JWT');
  const field = label('JSON Web Token');
  const token = (claims) => [{ alg: 'HS256', typ: 'JWT' }, claims].map((x) => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.') + '.c2ln';
  const now = Math.floor(Date.now() / 1000);
  await field.fill(token({ sub: 'jwt-geheim', name: '<b>Jörg</b>', iat: now - 60, exp: now + 7230 }));
  ok(await seen('Läuft ab: in 2 Stunden'), 'time left', await widget.locator('.tool-status').first().textContent());
  ok((await widget.locator('.tool-code').last().textContent()).includes('"name": "<b>Jörg</b>"'), 'shows the payload as text');
  ok(await seen('Die Signatur wird nicht geprüft'), 'says that the signature is not checked');
  await press('Header kopieren');
  ok((await clipboard()) === '{\n  "alg": "HS256",\n  "typ": "JWT"\n}', 'copies the header');
  await field.fill(token({ exp: now - 7230 }));
  ok((await seen('Abgelaufen: vor 2 Stunden')) && (await widget.locator('.tool-status.bad').count()) === 1, 'expired');
  await field.fill(token({ nbf: now + 7230 }));
  ok(await seen('Gilt noch nicht, erst in 2 Stunden'), 'not valid yet');
  await field.fill(token({}));
  ok((await seen('Ohne Ablaufzeit')) && (await widget.locator('dd').count()) === 0, 'no times');
  await field.fill('kein.token.hier');
  ok((await seen('Das ist kein lesbares JWT')) && (await widget.locator('.tool-code').count()) === 0, 'no token');
  await field.fill('');
  ok(!(await widget.locator('.tool-status').first().isVisible()), 'empty is no error');
  await field.fill(token({ sub: 'jwt-geheim' }));
});

let password;
await step('generator', async () => {
  await tab('Generator');
  const shown = () => label('Passwort').textContent();
  password = await shown();
  ok(password.length === 20 && (await seen(/Sehr stark, rund 12\d Bit/)), 'starts with a strong one', await widget.locator('.tool-status').first().textContent());
  await press('Passwort kopieren');
  ok((await clipboard()) === password, 'copies');
  await press('Neues Passwort');
  ok((await shown()) !== password, 'makes a new one');
  await label('Länge').fill('8');
  ok((await shown()).length === 8 && (await seen('Eher schwach')), 'short is weak');
  await label('Großbuchstaben').uncheck();
  await label('Sonderzeichen').uncheck();
  ok(/^[a-z\d]{8}$/.test(await shown()), 'only the chosen kinds', await shown());
  const uuids = () => widget.locator('dd').allTextContents();
  const [v4, v7] = await uuids();
  ok(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab]/.test(v4) && /^[\da-f]{8}-[\da-f]{4}-7[\da-f]{3}-[89ab]/.test(v7), 'both versions', `${v4} ${v7}`);
  await press('Neue UUIDs');
  const next = await uuids();
  ok(next[0] !== v4 && next[1] > v7, 'v7 sorts by time');
  await press('UUID v4 kopieren');
  ok((await clipboard()) === next[0], 'copies a UUID');
  await press('Werkzeug zurücksetzen');
  ok((await shown()).length === 20 && (await label('Großbuchstaben').isChecked()), 'reset');
  password = await shown();
});

await step('URL', async () => {
  await tab('URL');
  const field = label('Adresse, Parameter oder Text');
  await field.fill('https://shop.example/tee?utm_source=news&farbe=gr%C3%BCn#unten');
  const rows = await widget.locator('dd').allTextContents();
  ok(rows.join('|') === 'shop.example|/tee|unten|news|grün|https://shop.example/tee?farbe=gr%C3%BCn#unten', 'takes it apart', rows.join('|'));
  await press('Ohne Tracking kopieren');
  ok((await clipboard()) === 'https://shop.example/tee?farbe=gr%C3%BCn#unten', 'copies the clean address');
  await field.fill('a&b ü');
  await press('Kodieren');
  ok((await field.inputValue()) === 'a%26b%20%C3%BC', 'encodes');
  await press('Dekodieren');
  ok((await field.inputValue()) === 'a&b ü', 'decodes');
  await field.fill('100%');
  await press('Dekodieren');
  ok((await seen('ungültige %-Zeichen')) && (await field.inputValue()) === '100%', 'explains errors');
});

await step('px/rem', async () => {
  await tab('px/rem');
  await label('px').fill('20');
  ok((await label('rem').inputValue()) === '1.25', 'px to rem', await label('rem').inputValue());
  await label('rem').fill('0,5');
  ok((await label('px').inputValue()) === '8', 'rem to px');
  await label('Fenster schmal (px)').fill('400');
  await label('Fenster breit (px)').fill('1200');
  ok(await seen('clamp(1rem, 0.75rem + 1vw, 1.5rem)'), 'clamp', await widget.locator('dd').textContent());
  await label('1 rem in px').fill('10');
  ok((await label('rem').inputValue()) === '0.8' && (await seen('clamp(1.6rem, 1.2rem + 1vw, 2.4rem)')), 'other base', await widget.locator('dd').textContent());
  await label('1 rem in px').fill('0');
  ok(await seen('Gib überall eine Zahl ein'), 'zero is no base');
  await press('Werkzeug zurücksetzen');
  ok((await label('px').inputValue()) === '16' && (await label('rem').inputValue()) === '1', 'reset');
});

await step('Regex', async () => {
  await tab('Regex');
  await label('Regulärer Ausdruck').fill('(?<key>\\w+)=(\\d+)');
  await label('Text zum Testen').fill('a=1 <b>b=22</b> c=x');
  await p.waitForTimeout(400);
  ok((await widget.locator('mark').allTextContents()).join() === 'a=1,b=22', 'marks matches');
  ok((await widget.locator('.regex-output pre').textContent()) === 'a=1 <b>b=22</b> c=x', 'text stays text');
  ok((await widget.locator('dt').allTextContents()).join() === '1.key,1.2,2.key,2.2', 'lists groups', (await widget.locator('dt').allTextContents()).join());
  await label('Flags').fill('');
  await p.waitForTimeout(300);
  ok((await widget.locator('mark').count()) === 1, 'only the first one without g');
  await label('Regulärer Ausdruck').fill('(a');
  await p.waitForTimeout(300);
  ok(await widget.locator('.tool-status.bad').isVisible(), 'explains errors');
  await label('Text zum Testen').fill('a'.repeat(40) + '!');
  await label('Regulärer Ausdruck').fill('^(a+)+$');
  const started = Date.now();
  await p.evaluate(() => 1);
  ok(Date.now() - started < 300, 'the page does not freeze');
  await widget.getByText('braucht zu lange').waitFor();
  ok(Date.now() - started < 2500, 'a slow expression is stopped');
  await label('Flags').fill('g');
  await label('Regulärer Ausdruck').fill('');
  await label('Regulärer Ausdruck').fill('x*');
  await p.waitForTimeout(300);
  ok(await seen('42 Treffer'), 'empty matches end');
});

await step('color', async () => {
  await tab('Farbe');
  await label('Beliebige CSS-Farbe').fill('rebeccapurple');
  const values = await widget.locator('dd').allTextContents();
  ok(values.join() === '#663399,rgb(102 51 153),hsl(270 50% 40%),oklch(44% 0.16 303.4)', 'converts', values.join());
  ok(await seen('zu Weiß 8,4 : 1'), 'contrast', await widget.locator('.tool-status').last().textContent());
  await press('HEX kopieren');
  ok((await clipboard()) === '#663399', 'copies');
  await label('Beliebige CSS-Farbe').fill('blaugrün');
  ok(await seen('Diese Farbe kenne ich nicht'), 'unknown color');
  await p.evaluate(() => {
    window.EyeDropper = class {
      open() {
        return Promise.resolve({ sRGBHex: '#ff0000' });
      }
    };
  });
  await press('Farbe vom Bildschirm aufnehmen');
  ok((await widget.locator('dd').first().textContent()) === '#ff0000', 'picks from the screen');
});

await step('contrast', async () => {
  await tab('Kontrast');
  const verdicts = async () => (await widget.locator('.contrast-table td.pass, .contrast-table td.fail').allTextContents()).map((x) => x[0]).join('');
  const ratio = () => widget.locator('.contrast-ratio').textContent();
  await label('Textfarbe').fill('#777777');
  ok((await ratio()) === '4,47 : 1' && (await verdicts()) === '✗✗✓✗✓', 'just too low for AA', `${await ratio()} ${await verdicts()}`);
  const suggested = await widget.locator('dd').first().textContent();
  await label('Textfarbe').fill(suggested);
  ok((await verdicts()) === '✓✗✓✓✓', 'the suggestion passes AA', `${suggested} ${await verdicts()}`);
  await label('Textfarbe').fill('#ffffff');
  await label('Hintergrundfarbe').fill('#56635f');
  const names = (await widget.locator('dt').allTextContents()).join();
  ok(names === 'AAA: Hintergrund', 'white text needs another background', names);
  await label('Hintergrundfarbe').fill(await widget.locator('dd').first().textContent());
  ok((await verdicts()) === '✓✓✓✓✓', 'which then passes AAA', await verdicts());
  await label('Textfarbe').fill('white');
  await label('Hintergrundfarbe').fill('black');
  ok((await ratio()) === '21 : 1' && (await verdicts()) === '✓✓✓✓✓' && (await widget.locator('dd').count()) === 0, 'maximum needs no suggestion');
  await press('Farben tauschen');
  ok((await label('Textfarbe').inputValue()) === 'black', 'swaps');
  await label('Textfarbe').fill('rgb(0 0 0 / 50%)');
  await label('Hintergrundfarbe').fill('#fff');
  ok((await ratio()) === '4 : 1', 'translucent text counts as it looks', await ratio());
  await label('Hintergrundfarbe').fill('nix');
  ok((await seen('Diese Farbe kenne ich nicht')) && (await widget.locator('.contrast-table').count()) === 0, 'unknown color');
  await press('Werkzeug zurücksetzen');
  ok((await label('Hintergrundfarbe').inputValue()) === '#ffffff', 'reset');
});

await step('time', async () => {
  await tab('Zeit');
  const field = label('Unix-Zeit oder Datum');
  ok(Math.abs(Number(await field.inputValue()) - Date.now() / 1000) < 5, 'starts with now');
  await field.fill('1798300800000');
  ok((await seen('Erkannt als Unix-Zeit in ms')) && (await seen('2026-12-26T16:00:00.000Z')), 'reads ms');
  await field.fill('26.12.2026 17:00');
  ok((await widget.locator('dd').allTextContents()).includes(String(new Date(2026, 11, 26, 17).getTime() / 1000)), 'reads dates');
  await field.fill('gestern');
  ok(await seen('weder Unix-Zeit noch Datum'), 'unreadable');
});

await step('reset', async () => {
  const reset = () => press('Werkzeug zurücksetzen');
  const undo = p.locator('.toasts').getByRole('button', { name: 'Rückgängig' }).last();
  await reset();
  ok(/^\d{10}$/.test(await label('Unix-Zeit oder Datum').inputValue()), 'time goes back to now');
  await tab('Farbe');
  await reset();
  ok((await label('Beliebige CSS-Farbe').inputValue()) === '' && (await widget.locator('dd').first().textContent()) === '#12737a', 'color to its first one');
  await tab('Regex');
  await label('Regulärer Ausdruck').fill('b+');
  await label('Text zum Testen').fill('abba');
  await p.waitForTimeout(300);
  await reset();
  ok((await label('Regulärer Ausdruck').inputValue()) === '' && (await label('Flags').inputValue()) === 'g' && (await widget.locator('mark').count()) === 0, 'regex is empty');
  await tab('Base64');
  await label('Klartext').fill('weg');
  await reset();
  ok((await label('Klartext').inputValue()) === '' && (await label('Base64').inputValue()) === '', 'both fields are empty');
  ok(await label('Klartext').evaluate((el) => el === document.activeElement), 'ready to type');
  await undo.click();
  await p.waitForTimeout(150);
  ok((await label('Klartext').inputValue()) === 'weg' && (await label('Base64').inputValue()) === 'd2Vn', 'undo brings it back');
  await tab('JSON');
  ok((await label('JSON').inputValue()) === '{"a": 1,}', 'other tools are left alone');
  await tab('Zeit');
});

await step('switching', async () => {
  await p.keyboard.press('Escape');
  await widget.getByRole('tab', { name: 'Zeit' }).focus();
  await p.keyboard.press('ArrowRight');
  ok(await label('JSON').isVisible(), 'arrow keys wrap around');
  ok((await label('JSON').inputValue()) === '{"a": 1,}', 'input is kept while switching');
  await tab('Farbe');
  const stored = await p.evaluate(async () => JSON.stringify(await chrome.storage.local.get(null)));
  ok(!stored.includes('rebecca') && !stored.includes(password) && !stored.includes('jwt-geheim') && !stored.includes('eyJ') && !stored.includes('SGFsbG8') && !stored.includes('12345678901234567890'), 'nothing typed in is stored');
  await p.reload();
  await p.waitForTimeout(400);
  ok((await widget.getByRole('tab', { name: 'Farbe' }).getAttribute('aria-selected')) === 'true', 'remembers the tool');
  ok((await overlaps(p)) === 0, 'no overlaps');
});

await step('narrow', async () => {
  const columns = async (count) => {
    await p.evaluate(async (n) => {
      const store = await import(chrome.runtime.getURL('/lib/store.js'));
      await store.update((s) => { s.settings.columns = n; });
    }, count);
    await p.waitForTimeout(500);
  };
  const list = widget.getByRole('combobox', { name: 'Werkzeug wählen' });
  const lines = () => widget.getByRole('tab', { includeHidden: true }).evaluateAll((tabs) => new Set(tabs.map((x) => x.offsetTop)).size);
  const seenAs = [];
  for (const count of [2, 3, 4, 5]) {
    await columns(count);
    const [asList, asTabs] = [await list.isVisible(), await widget.getByRole('tablist').isVisible()];
    seenAs.push([count, await lines(), asList ? 'list' : 'tabs']);
    ok(asList !== asTabs && asList === (await lines()) > 2, `list from three lines on, ${count} columns`, seenAs.at(-1).join());
  }
  ok(new Set(seenAs.map((x) => x[2])).size === 2, 'both occur', seenAs.join(' | '));
  ok((await list.inputValue()) === 'color', 'shows the open tool', await list.inputValue());
  await list.selectOption({ label: 'JSON' });
  ok(await label('JSON').isVisible(), 'switches the tool');
  ok((await overlaps(p)) === 0, 'no overlaps');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
