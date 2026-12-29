import { ok } from './helpers.mjs';
import * as tools from '../lib/tools.js';

const same = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), name, `${JSON.stringify(a)} != ${JSON.stringify(b)}`);

const source = '{"a":[1,{"b":"x, {y}: \\"z\\""},[],{}],"n":12345678901234567890,"e":1.0e5,"a":null}';
const pretty = tools.formatJson(source);
same(pretty.split('\n').slice(0, 6), ['{', '  "a": [', '    1,', '    {', '      "b": "x, {y}: \\"z\\""', '    },'], 'indents');
ok(pretty.includes('    [],\n    {}\n'), 'empty lists stay short', pretty);
ok(pretty.includes('12345678901234567890') && pretty.includes('1.0e5') && pretty.match(/"a":/g).length === 2, 'keeps numbers and repeated keys');
same(tools.formatJson(pretty, ''), source, 'minifying gives the original');
same(['"x"', '5', '[]', '{ }'].map((x) => tools.formatJson(x)), ['"x"', '5', '[]', '{}'], 'small values');
same(tools.jsonError('{"a": 1}'), null, 'valid');
same(tools.jsonError('{\n  "a": 1,\n  b: 2\n}'), { line: 3, column: 3 }, 'position of an error');
same(tools.jsonError('{"a": 1')?.line, 1, 'missing end');

const text = 'Grüße 👋 aus Münster\n';
same(tools.decodeBase64(tools.encodeBase64(text)), text, 'Base64 there and back');
same(tools.encodeBase64('Grüße'), 'R3LDvMOfZQ==', 'UTF-8');
same(tools.decodeBase64(' R3LDvMOf\nZQ '), 'Grüße', 'spaces and no padding');
same(tools.decodeBase64('Pz8_Pj4-'), '???>>>', 'URL-safe');
const fails = (value) => {
  try {
    tools.decodeBase64(value);
    return 'no error';
  } catch (error) {
    return error instanceof TypeError ? 'binary' : 'invalid';
  }
};
same([fails('a?b'), fails('/////w==')], ['invalid', 'binary'], 'tells invalid from binary');

same([tools.toHex([255, 0, 10]), tools.toRgb([255, 0, 10])], ['#ff000a', 'rgb(255 0 10)'], 'hex and rgb');
same([[255, 0, 0], [18, 115, 122], [128, 128, 128], [255, 255, 255]].map(tools.toHsl),
  ['hsl(0 100% 50%)', 'hsl(184 74% 27%)', 'hsl(0 0% 50%)', 'hsl(0 0% 100%)'], 'hsl');
same([[255, 0, 0], [255, 255, 255], [0, 0, 0]].map(tools.toOklch), ['oklch(62.8% 0.258 29.2)', 'oklch(100% 0 0)', 'oklch(0% 0 0)'], 'oklch');
same([tools.contrast([255, 255, 255], [0, 0, 0]), Number(tools.contrast([119, 119, 119], [255, 255, 255]).toFixed(2))], [21, 4.48], 'contrast');

const white = [255, 255, 255];
for (const [name, color, background, wanted] of [
  ['grey on white', [150, 150, 150], white, 4.5],
  ['yellow on white', [255, 204, 0], white, 7],
  ['dark on dark', [60, 60, 60], [30, 30, 30], 4.5],
  ['same color', [200, 60, 60], [200, 60, 60], 4.5],
]) {
  const better = tools.reachContrast(color, background, wanted);
  const reached = tools.contrast(better, background);
  ok(reached >= wanted && reached < wanted + 0.35, `suggestion for ${name} is just enough`, `${better} ${reached}`);
}
same(tools.reachContrast(white, [138, 154, 91], 4.5, true), null, 'a white background is not turned black');
ok(tools.reachContrast([86, 99, 95], white, 7, true)?.every((x, i) => x < [86, 99, 95][i]), 'a dark background gets darker');
same(tools.reachContrast([0, 0, 0], white, 4.5), [0, 0, 0], 'leaves a good color alone');
same(tools.reachContrast([100, 100, 100], [119, 119, 119], 7), null, 'no suggestion if nothing is enough');

const url = (value) => {
  const parsed = tools.parseUrl(value);
  return parsed && [parsed.url?.host ?? null, parsed.params, parsed.clean];
};
same(url('https://shop.example/tee?utm_source=news%20letter&farbe=gr%C3%BCn+blau&gclid=x#unten'),
  ['shop.example', [['utm_source', 'news letter'], ['farbe', 'grün blau'], ['gclid', 'x']], 'https://shop.example/tee?farbe=gr%C3%BCn+blau#unten'], 'address with tracking');
same(url('https://shop.example/?utm_source=a'), ['shop.example', [['utm_source', 'a']], 'https://shop.example/'], 'nothing left but tracking');
same(url('https://a.example/?b=1&b=2'), ['a.example', [['b', '1'], ['b', '2']], null], 'repeated parameters');
same([url('example.org/x')[0], url('localhost:3000/?a')[0], url('?a=1&b=%26')], ['example.org', 'localhost:3000', [null, [['a', '1'], ['b', '&']], null]], 'without a scheme and only parameters');
same(['', 'nur Text', 'wort', 'https://'].map(url), [null, null, null, null], 'no address');

const fluid = (from, to, minWidth, maxWidth, base = 16) => tools.fluidSize({ from, to, minWidth, maxWidth, base });
same(fluid(16, 24, 400, 1200), 'clamp(1rem, 0.75rem + 1vw, 1.5rem)', 'grows');
same(fluid(24, 16, 400, 1200), 'clamp(1rem, 1.75rem - 1vw, 1.5rem)', 'shrinks');
same(fluid(16, 64, 400, 1200), 'clamp(1rem, -0.5rem + 6vw, 4rem)', 'steep');
same(fluid(16, 24, 400, 400), null, 'same width');
same([tools.parseNumber('1,5'), tools.parseNumber(' .5 '), tools.parseNumber('x'), tools.parseNumber('')], [1.5, 0.5, NaN, NaN], 'numbers');

const iso = (value) => tools.parseTime(value)?.date.toISOString() ?? null;
same([iso('0'), iso('1798300800'), iso('1798300800000'), iso('1798300800000000')],
  ['1970-01-01T00:00:00.000Z', ...Array(3).fill('2026-12-26T16:00:00.000Z')], 's, ms and µs');
same(tools.parseTime('-86400').date.getTime(), -86400000, 'before 1970');
same([tools.parseTime('26.12.2026 17:05'), tools.parseTime('26.12.2026')].map((x) => x.date.getTime()),
  [new Date(2026, 11, 26, 17, 5).getTime(), new Date(2026, 11, 26).getTime()], 'German dates');
same(tools.parseTime('2026-12-26').date.getTime(), new Date(2026, 11, 26).getTime(), 'a day begins here at midnight');
same(['', 'morgen', '31.2.2026', '1.1.2026 25:00'].map(tools.parseTime), [null, null, null, null], 'unreadable');
same([tools.distance(-3 * 86400000), tools.distance(5400000), tools.distance(200)], [[-3, 'day'], [2, 'hour'], [0, 'second']], 'distance');

const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/];
const many = Array.from({ length: 400 }, () => tools.password({ length: 8 }).text);
ok(many.every((x) => x.length === 8 && kinds.every((kind) => kind.test(x))), 'every password has all kinds');
ok(new Set(many).size === 400, 'passwords differ');
ok(Array.from({ length: 200 }, () => tools.password({ length: 30, unambiguous: true }).text).every((x) => !/[Il1O0]/.test(x)), 'without similar characters');
const plain = tools.password({ length: 64, upper: false, digits: false, symbols: false });
ok(/^[a-z]{64}$/.test(plain.text) && plain.bits === 300, 'only small letters', JSON.stringify(plain));
const counts = {};
for (const c of Array.from({ length: 400 }, () => tools.password({ length: 64, upper: false, digits: false, symbols: false }).text).join('')) counts[c] = (counts[c] ?? 0) + 1;
ok(Object.keys(counts).length === 26 && Object.values(counts).every((n) => n > 800 && n < 1180), 'letters are evenly spread', JSON.stringify(counts));
const uuid = tools.uuid7(Date.UTC(2022, 1, 22, 19, 22, 22));
ok(/^017f22e2-79b0-7[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(uuid), 'UUID v7 as in RFC 9562', uuid);

const part = (value) => tools.encodeBase64(typeof value === 'string' ? value : JSON.stringify(value)).replace(/=+$/, '').replaceAll('+', '-').replaceAll('/', '_');
const token = `${part({ alg: 'HS256' })}.${part('{"sub":12345678901234567890,"name":"Jörg ???>>>","exp":1516239022}')}.c2ln`;
const read = tools.parseJwt(` Bearer ${token.slice(0, 20)}\n${token.slice(20)} `);
ok(read.payload.includes('12345678901234567890') && read.claims.name === 'Jörg ???>>>', 'reads a token', JSON.stringify(read));
same(tools.parseJwt(`${part({ alg: 'none' })}.${part({})}.`)?.payload, '{}', 'without a signature');
same(tools.parseJwt(`${part({ enc: 'A256GCM' })}.a.b.c.d`), { encrypted: true }, 'encrypted');
same(['', 'a.b.c', 'www.example.com', `${part([1])}.${part({})}.x`, `${part({})}.${part('null')}.x`].map(tools.parseJwt), [null, null, null, null, null], 'no token');
same([tools.claimDate(1516239022)?.toISOString(), tools.claimDate('1516239022'), tools.claimDate(undefined), tools.claimDate(1e300)], ['2018-01-18T01:30:22.000Z', null, null, null], 'times in a token');
