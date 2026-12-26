import { h, t, field, select } from './dom.js';
import { FormError } from './ui.js';
import { findPlaces } from './weather.js';

/** Text field with a place search. resolve() returns the chosen place, or null if the field is empty. */
export function placePicker(label, selected) {
  const input = h('input', { type: 'text', value: selected?.name ?? '', autocomplete: 'off' });
  const list = select([], '');
  const listField = field(t('weatherChoose'), list);
  const message = h('p', { class: 'form-error', role: 'alert' });
  let places = [];
  let searched = selected?.name ?? ''; // the text the current choice belongs to
  listField.hidden = true;

  async function search() {
    const text = input.value.trim();
    message.textContent = '';
    listField.hidden = true;
    places = [];
    searched = null;
    if (!text) return;
    let found;
    try {
      found = await findPlaces(text);
    } catch {
      throw new FormError(t('weatherSearchFailed'));
    }
    if (input.value.trim() !== text) return;
    if (!found.length) throw new FormError(t('weatherNoPlace', text));
    places = found;
    searched = text;
    list.replaceChildren(...found.map((p, i) => h('option', { value: i }, [p.name, p.detail].filter(Boolean).join(', '))));
    listField.hidden = false;
  }
  const searchHere = () => search().then(() => { if (places.length > 1) list.focus(); }, (e) => { message.textContent = e.message; });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || input.value.trim() === searched) return;
    event.preventDefault(); // searches instead of saving
    searchHere();
  });

  return {
    el: h('div', { class: 'stack' },
      h('div', { class: 'with-button' }, field(label, input),
        h('button', { type: 'button', class: 'button', onclick: searchHere }, t('weatherSearch'))),
      message, listField, h('p', { class: 'hint' }, t('weatherHint'))),
    async resolve() {
      const text = input.value.trim();
      if (!text) return null;
      if (text !== searched) {
        await search();
        if (places.length !== 1) throw new FormError(t('weatherChooseFirst'));
      }
      if (!places.length) return selected;
      const { name, lat, lon } = places[Number(list.value)];
      return { name, lat, lon };
    },
  };
}
