import { ACCENTS } from './accent.js';

/*
 * Content of the notes widget: { notes: [{ id, title, text, color, code }] }. The last note is the open one.
 *
 * color  key of ACCENTS, '' for none
 * code   shown as written in a monospaced font, without Markdown
 *
 * A single note without any of that is stored as a plain string, as all notes were until 1.26.
 */
const FIRST = 'first'; // id of a note that comes from a string

export const newNote = (values) => ({ id: crypto.randomUUID(), title: '', text: '', color: '', code: false, ...values });

/** Notes of a widget, at least one. code: whether Markdown was turned off in its settings until 1.26 */
export function parse(content, code = false) {
  const list = Array.isArray(content?.notes) ? content.notes : [];
  const notes = list.filter((x) => typeof x?.id === 'string' && typeof x.text === 'string').map((x) => ({
    id: x.id, title: String(x.title ?? ''), text: x.text, color: Object.hasOwn(ACCENTS, x.color) ? x.color : '', code: x.code === true,
  }));
  return notes.length ? notes : [newNote({ id: FIRST, text: typeof content === 'string' ? content : '', code })];
}

export function pack(notes, code = false) {
  const [note] = notes;
  return notes.length === 1 && !note.title && !note.color && note.code === code ? note.text : { notes };
}

/** What a note is called: its title or its first line without Markdown, '' if it is empty. */
export const nameOf = ({ title, text }) => title || (text.split('\n').find((line) => line.trim()) ?? '')
  .replace(/^\s*(#{1,6}\s+|>\s*|([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?|```.*$)/, '').replace(/^\s*\|\s*(.*?)\s*\|?\s*$/, '$1').replace(/\*\*|~~|`/g, '').trim().slice(0, 120);

/* Changes return a new list. They work by id, as another tab may have changed the notes meanwhile. */

/** A note that another tab has deleted comes back, as it is still in use here. */
export const change = (notes, note, values) => (notes.some((x) => x.id === note.id)
  ? notes.map((x) => (x.id === note.id ? { ...x, ...values } : x)) : [...notes, { ...note, ...values }]);
export const open = (notes, id) => [...notes.filter((x) => x.id !== id), ...notes.filter((x) => x.id === id)];
export const add = (notes, note) => [...notes.filter((x) => x.id !== note.id), note];
export function remove(notes, id) {
  const rest = notes.filter((x) => x.id !== id);
  return rest.length ? rest : [newNote()];
}
export const isBlank = ({ title, text }) => !title && !text.trim();
/** Puts notes from elsewhere before another one or else before the open one. They replace a single empty note. */
export function insert(notes, added, before) {
  const rest = notes.filter((x) => !added.some((o) => o.id === x.id));
  if (!rest.length || (rest.length === 1 && isBlank(rest[0]))) return added;
  const at = rest.findIndex((x) => x.id === before);
  return rest.toSpliced(at < 0 ? rest.length - 1 : at, 0, ...added);
}
/** Puts a note before another one. */
export function moveBefore(notes, id, other) {
  const note = notes.find((x) => x.id === id);
  const rest = notes.filter((x) => x.id !== id);
  const at = rest.findIndex((x) => x.id === other);
  return note && at >= 0 ? rest.toSpliced(at, 0, note) : notes;
}
