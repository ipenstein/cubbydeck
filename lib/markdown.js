import { h, t, iconButton } from './dom.js';
import { guard, toast } from './ui.js';

/*
 * Small Markdown renderer for notes: headings, bold, italic, strikethrough, code, links, lists, tasks,
 * quotes, tables and rules. It builds DOM nodes and never HTML from a string, so a note can't inject anything.
 * A single line break is kept. Elements carry the line they come from in data-line.
 */
const INLINE = new RegExp([
  /\\([\\`*_~[\]#>|-])/, // 1 escaped character
  /(`+)(.+?)\2/, // 3 code
  /\*\*(?!\s)(.+?)\*\*/, // 4 bold
  /(?<!\w)__(?!\s)(.+?)__(?!\w)/, // 5 bold
  /~~(.+?)~~/, // 6 strikethrough
  /\*(?![\s*])(.+?)(?<!\s)\*/, // 7 italic
  /(?<!\w)_(?![\s_])(.+?)(?<!\s)_(?!\w)/, // 8 italic
  /\[([^\]]+)\]\(((?:https?:|mailto:)[^)\s]+)\)/, // 9 text, 10 address
  /(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)])/, // 11 bare address
].map((r) => r.source).join('|'), 'g');

const link = (href, content) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, content);

function inline(text) {
  const nodes = [];
  let end = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > end) nodes.push(text.slice(end, m.index));
    end = m.index + m[0].length;
    if (m[1]) nodes.push(m[1]);
    else if (m[3]) nodes.push(h('code', {}, m[3]));
    else if (m[4] || m[5]) nodes.push(h('strong', {}, inline(m[4] || m[5])));
    else if (m[6]) nodes.push(h('del', {}, inline(m[6])));
    else if (m[7] || m[8]) nodes.push(h('em', {}, inline(m[7] || m[8])));
    else if (m[10]) nodes.push(link(m[10], m[9]));
    else nodes.push(link(m[11], m[11].replace(/^https?:\/\//, '')));
  }
  if (end < text.length) nodes.push(text.slice(end));
  return nodes;
}

const FENCE = /^\s*```/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const QUOTE = /^\s*>\s?/;
const ITEM = /^(\s*)([-*+]|(\d+)[.)])\s+(.*)$/;
const TASK = /^\[([ xX])\]\s+(.*)$/;
const startsBlock = (text) => !text.trim() || [FENCE, HEADING, RULE, QUOTE, ITEM].some((r) => r.test(text));

/** Cells of a table row. "\|" is a character of the text. */
function cells(text) {
  const row = text.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  return row.split(/(?<!\\)\|/).map((cell) => cell.trim().replaceAll('\\|', '|'));
}
const hasCells = (text) => /(?<!\\)\|/.test(text);

/** Alignments of the columns if a table starts here: a row and below it as many cells of dashes. */
function tableAt(lines, i) {
  const [head, dashes] = [lines[i].text, lines[i + 1]?.text ?? ''];
  if (!hasCells(head) || !hasCells(dashes)) return null;
  const marks = cells(dashes);
  if (marks.length !== cells(head).length || !marks.every((mark) => /^:?-+:?$/.test(mark))) return null;
  return marks.map((mark) => (mark.endsWith(':') ? (mark.startsWith(':') ? 'center' : 'right') : null));
}

function tableRow(tag, { text, line }, aligns) {
  const values = cells(text);
  return h('tr', { dataset: { line } }, aligns.map((align, n) => h(tag, { align }, inline(values[n] ?? ''))));
}

function codeBlock(code, line) {
  const copy = () => guard(async () => {
    await navigator.clipboard.writeText(code);
    toast(t('copied'));
  });
  return h('div', { class: 'code', dataset: { line } }, h('pre', {}, h('code', {}, code)), iconButton('copy', t('copyCode'), copy));
}

function listItem(content, line, onTask) {
  const task = content.match(TASK);
  if (!task) return h('li', { dataset: { line } }, inline(content));
  const box = h('input', { type: 'checkbox', onchange: () => onTask(line, box.checked) });
  box.checked = task[1] !== ' ';
  return h('li', { class: `task${box.checked ? ' done' : ''}`, dataset: { line } }, h('label', {}, box, h('span', {}, inline(task[2]))));
}

function blocks(lines, onTask) {
  const result = [];
  let i = 0;
  while (i < lines.length) {
    const { text, line } = lines[i];
    const heading = text.match(HEADING);
    const aligns = tableAt(lines, i);
    if (!text.trim()) {
      i++;
    } else if (aligns) {
      const head = tableRow('th', lines[i], aligns);
      const rows = [];
      for (i += 2; i < lines.length && hasCells(lines[i].text); i++) rows.push(tableRow('td', lines[i], aligns));
      result.push(h('div', { class: 'table' }, h('table', {}, h('thead', {}, head), rows.length > 0 && h('tbody', {}, rows))));
    } else if (FENCE.test(text)) {
      const code = [];
      for (i++; i < lines.length && !FENCE.test(lines[i].text); i++) code.push(lines[i].text);
      i++;
      result.push(codeBlock(code.join('\n'), line));
    } else if (heading) {
      result.push(h(`h${Math.min(heading[1].length + 2, 5)}`, { dataset: { line } }, inline(heading[2])));
      i++;
    } else if (RULE.test(text)) {
      result.push(h('hr'));
      i++;
    } else if (QUOTE.test(text)) {
      const quoted = [];
      for (; i < lines.length && QUOTE.test(lines[i].text); i++) {
        quoted.push({ text: lines[i].text.replace(QUOTE, ''), line: lines[i].line });
      }
      result.push(h('blockquote', {}, blocks(quoted, onTask)));
    } else if (ITEM.test(text)) {
      const open = []; // lists from the outermost to the current one: { indent, tag, el }
      for (; i < lines.length; i++) {
        const item = lines[i].text.match(ITEM);
        if (!item || RULE.test(lines[i].text)) break;
        const indent = item[1].replaceAll('\t', '    ').length;
        const tag = item[3] ? 'ol' : 'ul';
        while (open.length > 1 && indent < open.at(-1).indent) open.pop();
        let list = open.at(-1);
        if (!list || indent > list.indent + 1 || tag !== list.tag) {
          const el = h(tag, { start: item[3] && item[3] !== '1' ? item[3] : null });
          if (list && indent > list.indent + 1) {
            list.el.lastElementChild.append(el);
          } else {
            open.pop();
            const parent = open.at(-1)?.el.lastElementChild;
            if (parent) parent.append(el);
            else result.push(el);
          }
          list = { indent, tag, el };
          open.push(list);
        }
        list.el.append(listItem(item[4], lines[i].line, onTask));
      }
    } else {
      const paragraph = h('p');
      do {
        if (paragraph.childNodes.length) paragraph.append(h('br'));
        paragraph.append(h('span', { dataset: { line: lines[i].line } }, inline(lines[i].text)));
        i++;
      } while (i < lines.length && !startsBlock(lines[i].text) && !tableAt(lines, i));
      result.push(paragraph);
    }
  }
  return result;
}

/** Renders Markdown to an array of elements. onTask(line, checked) is called when a task is ticked. */
export const renderMarkdown = (source, onTask) =>
  blocks(source.split('\n').map((text, line) => ({ text, line })), onTask);

/** Source with the task in a line set to checked or not. */
export function setTask(source, line, checked) {
  const lines = source.split('\n');
  lines[line] = lines[line].replace(/\[[ xX]\]/, checked ? '[x]' : '[ ]');
  return lines.join('\n');
}

/**
 * What Enter should do at the end of a list item: { insert } the text to add, or { remove } the number of
 * characters of an empty item to delete. null outside of lists.
 */
export function continueList(source, position) {
  const start = source.lastIndexOf('\n', position - 1) + 1;
  const m = source.slice(start, position).match(/^(\s*)([-*+]|(\d+)([.)]))(\s+)(\[[ xX]\]\s+)?(.*)$/);
  if (!m) return null;
  if (!m[7]) return { remove: position - start };
  return { insert: `\n${m[1]}${m[3] ? Number(m[3]) + 1 + m[4] : m[2]}${m[5]}${m[6] ? '[ ] ' : ''}` };
}

/** Puts marks like ** around the selection or takes them away: replace from..to by value, then select start..end. */
export function toggleMark(source, start, end, mark) {
  const n = mark.length;
  const selected = source.slice(start, end);
  // "*" next to a "**" belongs to that one, unless there are three.
  const count = (text) => text.length - text.replace(/\*+$/, '').length;
  const before = count(source.slice(0, start));
  const after = count([...source.slice(end)].reverse().join(''));
  const has = (stars) => (n === 1 ? stars % 2 === 1 : stars >= 2);
  if (has(before) && has(after)) return { from: start - n, to: end + n, value: selected, start: start - n, end: end - n };
  // Marks don't work next to spaces.
  const [, left, core, right] = /^(\s*)([^]*?)(\s*)$/.exec(selected);
  const at = start + left.length + n;
  return { from: start, to: end, value: left + mark + core + mark + right, start: at, end: at + core.length };
}
