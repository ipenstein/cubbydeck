/*
 * To add a widget type: create a module like clock.js and list it here.
 *
 * type, label, icon   identity; label is a message key, icon a name from lib/dom.js. The messages <label>Short and
 *                     <label>Long describe the widget in the menus and in its settings.
 * header              whether new widgets show their header
 * scrollable          true if the user can set the height, the content then scrolls
 * fields              settings: { key, type: 'select' | 'checkbox' | 'number' | 'folder' | 'place', label, default,
 *                     options (select), min and max (number) }
 * shareable           true if the content is the same everywhere, e.g. medication: profiles then share one widget
 * confirmRemove       message key of a question asked before the widget and its content are deleted
 * pill(ctx)           shows the widget minimized in the toolbar, may be missing. Fills ctx.el and gets ctx.config,
 *                     ctx.minimized ('widget' or 'focus', what it was before), ctx.open(), ctx.openSettings()
 *                     and ctx.focusMode(options)
 * render(ctx)         fills ctx.body, may return a cleanup function
 *
 * Fields with hidden: true are kept, but not shown in the settings.
 *
 * ctx.id                   id of this widget
 * ctx.config               the settings from "fields"
 * ctx.data                 content of this widget: get(), set(value), onChange(fn)
 * ctx.setTitle(text)       title shown while the user hasn't set one
 * ctx.setActions(...els)   extra buttons in the header
 * ctx.openSettings()       opens the settings of this widget
 * ctx.board                board.add(type, content, point) adds another widget, board.showSpot(point) shows where
 * ctx.minimize()           minimizes a widget that has a pill
 * ctx.focusMode(options)   shows something in the middle of the window instead of the board, see focus-mode.js
 */
import bookmarks from './bookmarks.js';
import search from './search.js';
import clock from './clock.js';
import calendar from './calendar.js';
import notes from './notes.js';
import feeds from './feeds.js';
import medication from './medication.js';
import habits from './habits.js';
import parking from './parking.js';
import pomodoro from './pomodoro.js';
import snippets from './snippets.js';
import tools from './tools.js';
import welcome from './welcome.js';

export const WIDGETS = Object.fromEntries([bookmarks, search, clock, calendar, notes, snippets, feeds, medication, habits, pomodoro, parking, tools, welcome].map((w) => [w.type, w]));
