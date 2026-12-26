import { h, t } from '../lib/dom.js';
import { guard } from '../lib/ui.js';

export default {
  type: 'notes',
  label: 'widgetNotes',
  icon: 'note',
  color: 'orange',
  header: true,
  scrollable: true,
  fields: [],
  async render({ body, data }) {
    const text = h('textarea', { class: 'notes', placeholder: t('notesPlaceholder'), 'aria-label': t('widgetNotes'), rows: 4 });
    let timer = null;
    const flush = () => {
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
      guard(() => data.set(text.value));
    };
    const show = (value) => { text.value = typeof value === 'string' ? value : ''; };

    show(await data.get());
    text.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(flush, 300);
    });
    text.addEventListener('blur', flush);
    window.addEventListener('pagehide', flush);
    // Same note edited in another tab. What is being typed here wins.
    const stop = data.onChange((value) => { if (timer === null) show(value); });
    body.append(text);
    return () => {
      flush();
      stop();
      window.removeEventListener('pagehide', flush);
    };
  },
};
