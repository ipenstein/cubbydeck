import { start, ok, step, overlaps } from './helpers.mjs';

const { ctx, p, errors } = await start('notes', true, { permissions: ['clipboard-read', 'clipboard-write'] });
const widget = p.locator('.type-notes');
const text = widget.locator('textarea');
const view = widget.locator('.note-view');
const away = async () => {
  await p.getByRole('searchbox').focus();
  await p.waitForTimeout(100);
};
const write = async (value) => {
  if (await view.isVisible()) {
    await view.focus();
    await p.keyboard.press('Enter');
  }
  await text.fill(value);
  await away();
};
const html = () => view.evaluate((el) => el.innerHTML.replace(/ (data-line|data-tip|class|type|aria-label|target|rel)="[^"]*"/g, ''));

await step('formatting', async () => {
  ok(await text.isVisible(), 'an empty note is a text field');
  const cases = [
    ['# Titel', '<h3>Titel</h3>'],
    ['**fett** *kursiv* ~~weg~~ `a*b*c`', '<p><span><strong>fett</strong> <em>kursiv</em> <del>weg</del> <code>a*b*c</code></span></p>'],
    ['eins\nzwei\n\ndrei', '<p><span>eins</span><br><span>zwei</span></p><p><span>drei</span></p>'],
    ['5 * 3 * 2 und snake_case_name', '<p><span>5 * 3 * 2 und snake_case_name</span></p>'],
    ['\\*kein kursiv\\*', '<p><span>*kein kursiv*</span></p>'],
    ['- a\n  - b\n- c\n\n3. d\n4. e', '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul><ol start="3"><li>d</li><li>e</li></ol>'],
    ['- a\n    - b\n        - c\n- d', '<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ul>'],
    ['> Zitat\n> **x**', '<blockquote><p><span>Zitat</span><br><span><strong>x</strong></span></p></blockquote>'],
    ['a\n---\nb', '<p><span>a</span></p><hr><p><span>b</span></p>'],
    ['Siehe https://example.org/a_b_c.', '<p><span>Siehe <a href="https://example.org/a_b_c">example.org/a_b_c</a>.</span></p>'],
    ['[Text](https://example.org/)', '<p><span><a href="https://example.org/">Text</a></span></p>'],
    ['[x](javascript:alert(1))', '<p><span>[x](javascript:alert(1))</span></p>'],
    ['<img src=x onerror=alert(1)> <b>x</b>', '<p><span>&lt;img src=x onerror=alert(1)&gt; &lt;b&gt;x&lt;/b&gt;</span></p>'],
  ];
  for (const [source, expected] of cases) {
    await write(source);
    const result = await html();
    ok(result === expected, JSON.stringify(source), result);
  }
});

await step('tables', async () => {
  const table = (head, ...rows) => `<div><table><thead><tr>${head}</tr></thead>${rows.length ? `<tbody>${rows.map((x) => `<tr>${x}</tr>`).join('')}</tbody>` : ''}</table></div>`;
  const cases = [
    ['| A | B |\n|---|---|\n| 1 | **2** |\n| 3 | 4 |', table('<th>A</th><th>B</th>', '<td>1</td><td><strong>2</strong></td>', '<td>3</td><td>4</td>')],
    ['A | B | C\n:-- | :-: | --:\n1 | 2 | 3', table('<th>A</th><th align="center">B</th><th align="right">C</th>', '<td>1</td><td align="center">2</td><td align="right">3</td>')],
    ['| A | B |\n|---|---|\n| 1 |\n| 1 | 2 | 3 |\n| | x |', table('<th>A</th><th>B</th>', '<td>1</td><td></td>', '<td>1</td><td>2</td>', '<td></td><td>x</td>')],
    ['| a \\| b |\n|---|', table('<th>a | b</th>')],
    ['davor\n| A |\n|---|\n| 1 |\ndanach', `<p><span>davor</span></p>${table('<th>A</th>', '<td>1</td>')}<p><span>danach</span></p>`],
    ['> | A |\n> |---|\n> | 1 |', `<blockquote>${table('<th>A</th>', '<td>1</td>')}</blockquote>`],
    ['| A | B |\n|---|\n| 1 | 2 |', '<p><span>| A | B |</span><br><span>|---|</span><br><span>| 1 | 2 |</span></p>'],
    ['ja | nein', '<p><span>ja | nein</span></p>'],
    ['| <b>x</b> |\n|---|\n| [y](javascript:alert(1)) |', table('<th>&lt;b&gt;x&lt;/b&gt;</th>', '<td>[y](javascript:alert(1))</td>')],
  ];
  for (const [source, expected] of cases) {
    await write(source);
    const result = await html();
    ok(result === expected, JSON.stringify(source), result);
  }
  await write('| A | B |\n|---|---|\n| eins | zwei |\n| drei | vier |');
  await view.getByRole('cell', { name: 'zwei' }).click();
  ok(await text.isVisible() && await text.evaluate((el) => el.value.slice(0, el.selectionStart).endsWith('| zwei |')), 'a click edits its row');
  const wide = Array.from({ length: 12 }, (_, i) => `Spaltenname${i}`).join(' | ');
  await write(`${wide}\n${Array(12).fill('---').join(' | ')}`);
  const sizes = await view.evaluate((el) => [el.scrollWidth - el.clientWidth, el.querySelector('.table').scrollWidth > el.clientWidth, document.documentElement.scrollWidth - innerWidth]);
  ok(sizes[0] <= 0 && sizes[1] && sizes[2] <= 0, 'only a wide table scrolls', sizes.join());
});

await step('code', async () => {
  await write('```js\nconst a = "<b>";\n  **b**\n```\ndanach');
  ok((await view.locator('pre').textContent()) === 'const a = "<b>";\n  **b**', 'kept as written');
  await view.getByRole('button', { name: 'Code kopieren' }).click();
  ok((await p.evaluate(() => navigator.clipboard.readText())) === 'const a = "<b>";\n  **b**', 'copied');
  ok(await view.isVisible(), 'copying does not start editing');
  await write('```\noffen');
  ok((await view.locator('pre').textContent()) === 'offen', 'works without an end');
});

await step('tasks', async () => {
  await write('Einkauf\n- [ ] Milch\n- [x] Brot\n  - [ ] Körner');
  await view.getByRole('checkbox', { name: 'Milch' }).check();
  await p.waitForTimeout(150);
  ok((await text.inputValue()) === 'Einkauf\n- [x] Milch\n- [x] Brot\n  - [ ] Körner', 'changes the text', await text.inputValue());
  ok(await view.getByRole('checkbox', { name: 'Milch' }).evaluate((el) => el === document.activeElement), 'focus kept');
  await p.reload();
  await p.waitForTimeout(400);
  ok(await view.getByRole('checkbox', { name: 'Milch' }).isChecked(), 'survives a reload');
});

await step('editing', async () => {
  await write('erste Zeile\n\nzweite Zeile\n\ndritte');
  await view.getByText('zweite Zeile').click();
  ok((await text.evaluate((el) => el.selectionStart)) === 25, 'cursor at the clicked line');
  await p.keyboard.type('!');
  await p.keyboard.press('Escape');
  ok((await view.textContent()).includes('zweite Zeile!'), 'Escape shows the result');
  await p.keyboard.press('Enter');
  ok(await text.isVisible(), 'Enter edits');
  await text.fill('');
  await p.keyboard.type('- eins\nzwei\n\n3. drei\nvier');
  ok((await text.inputValue()) === '- eins\n- zwei\n3. drei\n4. vier', 'lists continue', JSON.stringify(await text.inputValue()));
  await p.keyboard.press('Control+z');
  ok((await text.inputValue()) !== '- eins\n- zwei\n3. drei\n4. vier', 'undo works');
});

await step('shortcuts', async () => {
  await write('');
  await text.click();
  await p.keyboard.type('sehr wichtig');
  await p.keyboard.press('Control+Shift+ArrowLeft');
  await p.keyboard.press('Control+b');
  ok((await text.inputValue()) === 'sehr **wichtig**', 'bold', await text.inputValue());
  await p.keyboard.press('Control+i');
  ok((await text.inputValue()) === 'sehr ***wichtig***', 'and italic', await text.inputValue());
  await p.keyboard.press('Control+b');
  ok((await text.inputValue()) === 'sehr *wichtig*', 'not bold', await text.inputValue());
  await p.keyboard.press('Control+i');
  ok((await text.inputValue()) === 'sehr wichtig', 'plain again', await text.inputValue());
});

await step('other tab', async () => {
  await write('hier');
  const other = await ctx.newPage();
  await other.goto('chrome://newtab/');
  await other.locator('.note-view').click();
  await other.keyboard.type(' und **dort**');
  await other.waitForTimeout(600);
  ok((await view.locator('strong').textContent()) === 'dort', 'follows formatted');
  await other.close();
});

await step('plain text', async () => {
  const toggle = widget.getByRole('button', { name: 'Markdown formatieren' });
  await toggle.click();
  await p.waitForTimeout(300);
  ok((await text.isVisible()) && (await text.inputValue()) === 'hier und **dort**', 'can be turned off');
  ok(/mono/i.test(await text.evaluate((el) => getComputedStyle(el).fontFamily)) && await toggle.getAttribute('aria-pressed') === 'false', 'monospaced');
  await p.reload();
  await text.waitFor();
  await toggle.click();
  ok(await view.isVisible(), 'and on again after a reload');
  ok((await overlaps(p)) === 0, 'no overlaps');
});

ok(!errors.length, 'no errors', JSON.stringify(errors));
await ctx.close();
