import { t } from './dom.js';
import { draggable } from './drag.js';
import * as notes from './notes.js';
import { guard, toast } from './ui.js';
import * as store from './store.js';

/*
 * Moves notes between widgets, to a place of their own on the board, and whole widgets into others.
 * A note is always added first and then removed, so that it can't get lost in between.
 */
const stacks = new Map(); // widget id -> change(fn) of the notes widgets on the page

export function registerStack(id, change) {
  stacks.set(id, change);
  return () => { if (stacks.get(id) === change) stacks.delete(id); };
}

/** Changes the notes of a widget, which may meanwhile belong to a profile that isn't shown. Resolves to true once stored. */
async function edit(id, fn) {
  if (stacks.has(id)) return stacks.get(id)(fn);
  const widget = store.getState().widgets[id];
  if (!widget) return false;
  const code = !widget.config.markdown;
  return navigator.locks.request(`notes:${id}`, async () => {
    await store.setData(id, notes.pack(fn(notes.parse(await store.getData(id), code)), code));
    return true;
  });
}
const read = async (id) => notes.parse(await store.getData(id), !store.getState().widgets[id].config.markdown);
const copyOf = (note) => ({ ...note, id: crypto.randomUUID() }); // notes that were strings all have the same id
const without = (list) => (all) => list.reduce((rest, note) => notes.remove(rest, note.id), all);

let marked = null;
function mark(el, name) {
  marked?.classList.remove('drop-before', 'drop-into');
  marked = el;
  el?.classList.add(name);
}

/** Sheet of a widget before which a note would land, null if there is only one note. */
const sheetAt = (widget, y) => {
  const sheets = [...widget.querySelectorAll('.sheet')];
  return sheets.find((s) => y < s.getBoundingClientRect().top + 24) ?? sheets.at(-1) ?? null;
};

/** Lets a note be dragged out of the stack of a widget. place: ctx.board of the widget */
export function dragNote(handle, sheet, { id, note, place, flush }) {
  draggable(handle, () => {
    let drop = null; // run when released
    const own = sheet.closest('.widget');
    return {
      parent: document.body,
      list: sheet.parentElement,
      move(x, y, target) {
        drop = null;
        const widget = target?.closest('.type-notes');
        if (widget === own) {
          const before = sheetAt(own, y);
          const moves = before !== sheet && before !== sheet.nextElementSibling;
          mark(moves ? before : null, 'drop-before');
          place.showSpot(null);
          if (moves) drop = () => edit(id, (all) => notes.moveBefore(all, note.id, before.dataset.note));
        } else if (widget && stacks.has(widget.dataset.id)) {
          const before = sheetAt(widget, y);
          mark(before ?? widget, before ? 'drop-before' : 'drop-into');
          place.showSpot(null);
          drop = () => moveNote(id, note, widget.dataset.id, before?.dataset.note);
        } else {
          mark(null);
          place.showSpot({ x, y });
          drop = () => separate(id, note, { x, y }, place);
        }
      },
      end(dropped) {
        mark(null);
        place.showSpot(null);
        if (!dropped || !drop) return;
        flush();
        guard(drop);
      },
    };
  }, sheet);
}

/** The note as it is stored now, and a function that puts it back to where it was. */
async function take(id, { id: noteId }) {
  const all = await read(id);
  const at = all.findIndex((x) => x.id === noteId);
  if (at < 0) return {};
  const [note, next] = [all[at], all[at + 1]];
  return { note, giveBack: () => edit(id, (list) => (next ? notes.insert(list, [note], next.id) : notes.add(list, note))) };
}

async function moveNote(from, { id: noteId }, to, before) {
  const { note, giveBack } = await take(from, { id: noteId });
  if (!note) return;
  const copy = copyOf(note);
  if (!await edit(to, (all) => notes.insert(all, [copy], before))) return;
  await edit(from, without([note]));
  toast(t('noteMoved', notes.nameOf(note) || t('noteNew')), { label: t('undo'), run: async () => {
    if (await giveBack()) await edit(to, without([copy]));
  } });
}

/** Turns a note into a widget. */
async function separate(from, { id: noteId }, point, place) {
  const { note, giveBack } = await take(from, { id: noteId });
  if (!note) return;
  const copy = copyOf(note);
  const { scheme } = store.getState().widgets[from].config;
  const added = await place.add('notes', { notes: [copy] }, point, { scheme });
  await edit(from, without([note]));
  toast(t('noteMoved', notes.nameOf(note) || t('noteNew')), { label: t('undo'), run: async () => {
    if (!await giveBack() || !store.getState().widgets[added]) return;
    if ((await read(added)).length > 1) await edit(added, without([copy]));
    else await store.removeWidget(added);
  } });
}

/** Whether a widget can be dropped into another one to join their notes. */
export const canJoin = (id, into) => id !== into && stacks.has(id) && stacks.has(into);
export const markJoin = (el) => mark(el, 'drop-into');

/** Moves all notes of a widget into another one and removes it. */
export async function join(id, into) {
  await edit(id, (all) => all); // stores what has just been typed
  const { title } = store.getState().widgets[id];
  const all = (await read(id)).filter((x) => !notes.isBlank(x)).map(copyOf);
  if (all.length === 1 && !all[0].title) all[0].title = title;
  if (all.length && !await edit(into, (list) => notes.insert(list, all))) return;
  const restore = await store.removeWidget(id);
  toast(t(all.length === 1 ? 'noteJoined' : 'notesJoined', all.length), { label: t('undo'), run: async () => {
    await restore();
    await edit(into, without(all));
  } });
}
