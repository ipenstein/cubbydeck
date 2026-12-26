import { h, t } from '../lib/dom.js';
import { continueList, renderMarkdown, setTask } from '../lib/markdown.js';
import { guard } from '../lib/ui.js';

export default {
  type: 'notes',
  label: 'widgetNotes',
  icon: 'note',
  color: 'orange',
  header: true,
  scrollable: true,
  fields: [{ key: 'markdown', type: 'checkbox', label: 'markdown', default: true }],
  async render({ body, config, data }) {
    const text = h('textarea', {
      class: 'notes', placeholder: t(config.markdown ? 'notesPlaceholderMarkdown' : 'notesPlaceholder'), 'aria-label': t('widgetNotes'), rows: 4,
    });
    // Formatted note, shown while it isn't being edited.
    const view = h('div', { class: 'note-view', tabindex: 0, role: 'group', 'aria-label': t('noteView') });
    let editing = false;
    let timer = null;

    const flush = () => {
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
      guard(() => data.set(text.value));
    };
    const leave = () => { if (timer !== null) guard(() => data.setLate(text.value)); };
    const changed = () => {
      clearTimeout(timer);
      timer = setTimeout(flush, 300);
    };

    const paint = () => {
      const formatted = config.markdown && !editing && text.value.trim() !== '';
      if (formatted) {
        const focused = view.contains(document.activeElement) ? document.activeElement.closest('[data-line]')?.dataset.line : null;
        view.replaceChildren(...renderMarkdown(text.value, (line, checked) => {
          text.value = setTask(text.value, line, checked);
          changed();
          flush();
          paint();
        }));
        if (focused) view.querySelector(`[data-line="${focused}"] input`)?.focus();
      }
      text.hidden = formatted;
      view.hidden = !formatted;
    };

    /** Switches to the text field, with the cursor at the end of a line. */
    const edit = (line = null) => {
      editing = true;
      paint();
      const lines = text.value.split('\n');
      const position = line === null ? text.value.length : lines.slice(0, line + 1).join('\n').length;
      text.focus();
      text.setSelectionRange(position, position);
    };
    const show = (value) => {
      text.value = typeof value === 'string' ? value : '';
      paint();
    };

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
    text.addEventListener('input', changed);
    text.addEventListener('blur', () => {
      flush();
      if (!document.hasFocus()) return; // only the window was left, writing goes on afterwards
      editing = false;
      paint();
    });
    text.addEventListener('keydown', (event) => {
      if (!config.markdown || event.isComposing) return;
      if (event.key === 'Escape') {
        text.blur();
        view.focus();
      } else if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && text.selectionStart === text.selectionEnd) {
        const action = continueList(text.value, text.selectionStart);
        if (!action) return;
        event.preventDefault();
        // execCommand keeps the browser's undo history, setRangeText doesn't.
        if (action.insert) {
          document.execCommand('insertText', false, action.insert);
        } else {
          text.setSelectionRange(text.selectionStart - action.remove, text.selectionStart);
          document.execCommand('delete');
        }
      }
    });
    window.addEventListener('pagehide', leave);

    show(await data.get());
    // Same note edited in another tab. What is being typed here wins.
    const stop = data.onChange((value) => { if (timer === null) show(value); });
    body.append(text, view);
    return () => {
      flush();
      stop();
      window.removeEventListener('pagehide', leave);
    };
  },
};
