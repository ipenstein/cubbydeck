import { h, t, icon, iconButton } from '../lib/dom.js';
import { swatchOf } from '../lib/accent.js';
import { colorPicker, NO_COLOR } from '../lib/color-picker.js';
import { dragNote, registerStack } from '../lib/note-drag.js';
import { continueList, renderMarkdown, setTask, toggleMark } from '../lib/markdown.js';
import * as notes from '../lib/notes.js';
import { guard, toast } from '../lib/ui.js';

const MOVE_TIME = 200; // ms
const CHEATS = [['# ', 'cheatHeading'], ['- ', 'cheatList'], ['- [ ] ', 'cheatTask'], ['**', 'cheatBold'], ['*', 'cheatItalic'], ['`', 'cheatCode'], ['> ', 'cheatQuote'], ['| ', 'cheatTable']];

/** What can be written, shown in an empty note. */
function cheatSheet(id) {
  const sample = (mark, word) => (mark.endsWith(' ') ? mark + word : mark + word + mark);
  return h('div', { class: 'cheats', id }, h('p', {}, t('cheatIntro')), h('dl', {}, ...CHEATS.flatMap(([mark, key]) => [
    h('dt', {}, h('kbd', {}, sample(mark, t(`${key}Sample`)))), h('dd', {}, t(key))])));
}

export default {
  type: 'notes',
  label: 'widgetNotes',
  icon: 'note',
  header: false,
  scrollable: true,
  fields: [
    { key: 'scheme', type: 'select', label: 'noteScheme', default: 'board', options: [['board', 'noteSchemeBoard'], ['light', 'themeLight'], ['dark', 'themeDark']] },
    // Until 1.26 this was a setting, now each note has its own. Still needed for notes from back then.
    { key: 'markdown', type: 'checkbox', default: true, hidden: true },
  ],
  async render({ id, body, board, config, data, setActions, setTitle }) {
    const widget = body.parentElement;
    const code = !config.markdown;
    const scheme = { light: 'notes-light', dark: 'notes-dark' }[config.scheme]; // also around a sheet while it is dragged
    if (scheme) widget.classList.add(scheme);
    let list = [];
    let shown = ''; // which notes are on the page, in which order
    let editing = false;
    let moving = false; // the text field changes its place, which takes its focus
    let untitled = null; // id of a single note that offers a field for its title
    let timer = null;
    let storing = 0; // changes that are shown, but not stored yet
    const current = () => list.at(-1);

    const cheats = cheatSheet(`cheats-${id}`);
    const text = h('textarea', { class: 'notes', 'aria-label': t('widgetNotes'), rows: 4 });
    if (!CSS.supports('field-sizing: content')) { // Firefox up to 151
      const fit = () => {
        text.style.height = 'auto';
        text.style.height = `${text.scrollHeight}px`;
      };
      text.addEventListener('input', fit);
      text.addEventListener('focus', fit);
    }
    const field = h('div', { class: 'note-edit' }, cheats, text);
    // Formatted note, shown while it isn't being edited.
    const view = h('div', { class: 'note-view', tabindex: 0, role: 'group', 'aria-label': t('noteView') });
    const title = h('input', { type: 'text', class: 'sheet-title', 'aria-label': t('title'), placeholder: t('title'), maxlength: 200 });

    /* ---------- Content ---------- */

    /** Shows a change at once and stores it. The lock covers other tabs, so nothing gets lost. */
    const change = (fn) => {
      list = fn(list);
      paint();
      storing += 1;
      return guard(() => navigator.locks.request(`notes:${id}`, async () => {
        try {
          const next = fn(notes.parse(await data.get(), code));
          await data.set(notes.pack(next, code));
          if (timer === null && storing === 1) receive(next);
          return true;
        } finally {
          storing -= 1;
        }
      }));
    };
    /** Takes over what is stored. The note that is being written stays open. */
    const receive = (next) => {
      const { id: open } = current();
      list = editing && next.some((x) => x.id === open) ? notes.open(next, open) : next;
      paint();
    };
    const flush = () => {
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
      const note = current();
      const { value } = text;
      // Another tab may have opened a different one, but this is the one in use.
      change((all) => notes.open(notes.change(all, note, { text: value }), note.id));
    };
    const leave = () => { if (timer !== null) guard(() => data.setLate(notes.pack(notes.change(list, current(), { text: text.value }), code))); };
    const changed = () => {
      clearTimeout(timer);
      timer = setTimeout(flush, 300);
    };

    /* ---------- Actions ---------- */

    const add = iconButton('plus', t('noteAdd'), () => {
      flush();
      const note = notes.newNote();
      if (current().text || current().title) change((all) => notes.add(all, note));
      edit();
    });
    const markdown = iconButton('code', t('markdown'), () => {
      flush();
      const note = current();
      change((all) => notes.change(all, note, { code: !note.code }));
    });
    const addTitle = iconButton('title', t('noteTitle'), () => {
      flush();
      untitled = current().id;
      title.hidden = false;
      title.classList.add('asked');
      title.focus();
      paint();
    });
    const color = colorPicker(t('noteColor'), 'none', { value: 'none', label: t('noteNoColor'), color: NO_COLOR }, 'palette');
    color.el.addEventListener('change', () => {
      const value = color.value === 'none' ? '' : color.value;
      const note = current();
      change((all) => notes.change(all, note, { color: value }));
    });
    const remove = iconButton('trash', t('noteDelete'), () => {
      flush();
      const note = current();
      change((all) => notes.remove(all, note.id));
      toast(t('medDeleted', nameOf(note)), { label: t('undo'), run: () => change((all) => notes.add(all, note)) });
    });
    const open = (note) => {
      flush();
      change((all) => notes.open(all, note.id));
      (view.hidden ? text : view).focus({ preventScroll: true });
    };
    const nameOf = (note) => notes.nameOf(note) || t('noteNew');

    title.addEventListener('change', () => {
      const note = current();
      change((all) => notes.change(all, note, { title: title.value.trim() }));
    });
    title.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      edit();
    });
    title.addEventListener('blur', (event) => {
      if (moving || event.relatedTarget === text || !document.hasFocus()) return;
      editing = false;
      paint();
    });

    /* ---------- Display ---------- */

    const setColor = (el, value) => {
      el.classList.toggle('colored', value !== '');
      if (value) el.style.setProperty('--note', swatchOf(value));
      else el.style.removeProperty('--note');
    };

    function closedSheet(note) {
      const button = h('button', { type: 'button', class: 'sheet-title', 'data-tip': true, 'aria-expanded': 'false', onclick: () => open(note) }, nameOf(note));
      const el = h('section', { class: 'sheet', dataset: { note: note.id } }, icon('grip'), button);
      button.addEventListener('keydown', (event) => {
        const by = event.altKey && { ArrowUp: -1, ArrowDown: 1 }[event.key];
        if (!by) return;
        event.preventDefault();
        const at = list.findIndex((x) => x.id === note.id);
        const other = list[at + (by < 0 ? -1 : 2)]; // the open note stays at the end
        if (!other) return;
        change((all) => notes.moveBefore(all, note.id, other.id));
        body.querySelector(`[data-note="${CSS.escape(note.id)}"] .sheet-title`)?.focus();
      });
      dragNote(el, el, { id, note, place: board, flush });
      setColor(el, note.color);
      return el;
    }

    /** Puts the notes on the page. The others slide to their new place. */
    function build() {
      const tops = new Map([...body.querySelectorAll('.sheet')].map((el) => [el.dataset.note, el.offsetTop]));
      const focused = document.activeElement === text;
      const { selectionStart, selectionEnd } = text;
      moving = true;
      if (list.length === 1) {
        setActions(add, addTitle, markdown, color.el);
        body.replaceChildren(title, field, view);
      } else {
        const sheets = list.slice(0, -1).map(closedSheet);
        const main = h('section', { class: 'sheet open', dataset: { note: current().id } },
          h('div', { class: 'sheet-head' }, icon('grip'), title, markdown, color.el, remove), field, view);
        dragNote(main.firstChild, main, { id, note: current(), place: board, flush });
        setActions(add);
        body.replaceChildren(h('div', { class: scheme ? `note-stack ${scheme}` : 'note-stack' }, ...sheets, main));
        if (tops.size && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          for (const el of [...sheets, main]) {
            const from = tops.get(el.dataset.note);
            const by = from === undefined ? 0 : from - el.offsetTop;
            if (by) el.animate({ translate: [`0 ${by}px`, '0 0'] }, { duration: MOVE_TIME, easing: 'ease-out' });
          }
        }
      }
      moving = false;
      if (focused && editing) {
        text.focus({ preventScroll: true });
        text.setSelectionRange(selectionStart, selectionEnd);
      }
    }

    function paint() {
      const note = current();
      const stacked = list.length > 1;
      if (timer === null && text.value !== note.text) text.value = note.text;
      const state = JSON.stringify([note.id, list.slice(0, -1).map((x) => [x.id, nameOf(x), x.color])]);
      if (state !== shown) {
        shown = state;
        build();
      }
      if (document.activeElement !== title) title.value = note.title;
      // An empty note offers a title. Without one the field goes away with the focus, so the text doesn't jump before.
      if (!note.title && text.value.trim() === '') untitled = note.id;
      else if (untitled !== note.id || (!editing && document.activeElement !== title)) untitled = null;
      title.hidden = !stacked && !note.title && !untitled;
      title.classList.toggle('asked', untitled !== null); // a header shows the title as well, see newtab.css
      addTitle.hidden = untitled !== null;
      addTitle.classList.toggle('titled', note.title !== '');
      setTitle(!stacked && note.title ? note.title : t('widgetNotes'));
      markdown.setAttribute('aria-pressed', String(!note.code));
      color.set(note.color || 'none');
      widget.classList.toggle('stacked', stacked); // its background steps back behind the notes
      setColor(widget, stacked ? '' : note.color);
      if (stacked) setColor(body.querySelector('.sheet.open'), note.color);

      const formatted = !note.code && !editing && text.value.trim() !== '';
      if (formatted) {
        const focused = view.contains(document.activeElement) ? document.activeElement.closest('[data-line]')?.dataset.line : null;
        view.replaceChildren(...renderMarkdown(text.value, (line, checked) => {
          text.value = setTask(text.value, line, checked);
          changed();
          flush();
        }));
        if (focused) view.querySelector(`[data-line="${focused}"] input`)?.focus();
      }
      text.classList.toggle('code', note.code);
      field.hidden = formatted;
      view.hidden = !formatted;
      showCheats();
    }
    function showCheats() {
      cheats.hidden = current().code || text.value !== '';
      text.placeholder = current().code ? t('notesPlaceholder') : '';
      if (cheats.hidden) text.removeAttribute('aria-describedby');
      else text.setAttribute('aria-describedby', cheats.id);
    }

    /** Switches to the text field, with the cursor at the end of a line. */
    function edit(line = null) {
      editing = true;
      paint();
      const lines = text.value.split('\n');
      const position = line === null ? text.value.length : lines.slice(0, line + 1).join('\n').length;
      text.focus();
      text.setSelectionRange(position, position);
    }

    view.addEventListener('click', (event) => {
      if (event.target.closest('a, button, label')) return;
      if (!getSelection().isCollapsed) return; // text is being selected, not edited
      const line = event.target.closest('[data-line]')?.dataset.line;
      edit(line === undefined ? null : Number(line));
    });
    view.addEventListener('keydown', (event) => {
      if (event.target !== view || event.key !== 'Enter') return;
      event.preventDefault();
      edit();
    });

    text.addEventListener('focus', () => { editing = true; });
    text.addEventListener('input', () => { showCheats(); changed(); });
    text.addEventListener('blur', (event) => {
      if (moving) return;
      flush();
      if (!document.hasFocus()) return; // only the window was left, writing goes on afterwards
      if (event.relatedTarget === title) return; // stays as it is, the field would be gone before it gets the focus
      editing = false;
      paint();
    });
    // execCommand keeps the browser's undo history, setRangeText doesn't.
    const replace = (from, to, value) => {
      text.setSelectionRange(from, to);
      document.execCommand(value ? 'insertText' : 'delete', false, value);
    };
    text.addEventListener('keydown', (event) => {
      if (event.isComposing) return;
      const mark = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && { b: '**', i: '*' }[event.key.toLowerCase()];
      if (event.key === 'Escape') {
        text.blur();
        view.focus();
      } else if (current().code) {
        // Nothing gets formatted
      } else if (mark) {
        event.preventDefault();
        const { from, to, value, start, end } = toggleMark(text.value, text.selectionStart, text.selectionEnd, mark);
        replace(from, to, value);
        text.setSelectionRange(start, end);
      } else if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && text.selectionStart === text.selectionEnd) {
        const action = continueList(text.value, text.selectionStart);
        if (!action) return;
        event.preventDefault();
        if (action.insert) replace(text.selectionStart, text.selectionStart, action.insert);
        else replace(text.selectionStart - action.remove, text.selectionStart, '');
      }
    });
    window.addEventListener('pagehide', leave);
    // The quick search asks for a certain note.
    const reveal = ({ detail }) => {
      if (detail === current().id || !list.some((x) => x.id === detail)) return;
      flush();
      change((all) => notes.open(all, detail));
    };
    widget.addEventListener('reveal', reveal);

    list = notes.parse(await data.get(), code);
    paint();
    // Same notes edited in another tab. What is being typed here wins.
    const leaveStack = registerStack(id, (fn) => { flush(); return change(fn); });
    const stop = data.onChange((value) => { if (timer === null && !storing) receive(notes.parse(value, code)); });
    return () => {
      flush();
      leaveStack();
      stop();
      window.removeEventListener('pagehide', leave);
      widget.removeEventListener('reveal', reveal);
    };
  },
};
