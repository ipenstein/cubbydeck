import { h, t, icon, iconButton, field, checkbox, select, translatePage } from './lib/dom.js';
import { folderPicker } from './lib/bookmarks.js';
import { placePicker } from './lib/place-picker.js';
import { formDialog, FormError, guard, moveInMenu, toast } from './lib/ui.js';
import { draggable } from './lib/drag.js';
import { canJoin, join, markJoin } from './lib/note-drag.js';
import { initTooltips } from './lib/tooltip.js';
import { exportFile, lastExport, openBoardSettings } from './settings.js';
import { quickSearch } from './quick-search.js';
import { enterFocus, leaveFocus, morph } from './focus-mode.js';
import { isBackupDue, onBackupChanged, postpone } from './lib/backup.js';
import { accentStyle, colorTone } from './lib/accent.js';
import { imageTone } from './lib/tone.js';
import { blurredCopies, shadeFor } from './lib/blur.js';
import { WIDGETS } from './widgets/index.js';
import * as store from './lib/store.js';
import { LockedError } from './lib/vault.js';
import { clamp, insertAt, moveVertically, pack } from './lib/layout.js';

const board = document.querySelector('#board');
const GAP = 18; // px, between columns and widgets
const MIN_HEIGHT = 120; // px, of a widget with a set height
const FOLD_TIME = 180; // ms
const mounted = new Map(); // widget id -> { el, json, collapsed, destroy }
let preview = null; // arrangement shown while a widget is dragged or resized
let held = null; // { el, y } widget that must not end above this window position while its width changes

/* ---------- Widgets ---------- */


/** Changes whenever a widget has to be built anew. Collapsing doesn't, see fold(). */
const contentKey = (widget) => widget && JSON.stringify({ ...widget, collapsed: undefined });

function mount(widget) {
  const def = WIDGETS[widget.type];
  const { id } = widget;
  const cleanups = [];
  let alive = true;

  const title = h('h2', { 'data-tip': true }, widget.title || t(def.label));
  const actions = h('span', { class: 'actions' });
  const { collapsed } = widget;
  const body = h('div', { class: 'widget-body', hidden: collapsed });
  const header = h('header', {},
    iconButton('grip', t('move'), null, { class: 'icon-button grip', onkeydown: (e) => moveByKey(e, id) }),
    title,
    actions,
    iconButton('settings', t('widgetSettings'), () => openWidgetSettings(id)),
    iconButton('chevron', t(collapsed ? 'expand' : 'collapse'), () => guard(() =>
      store.update((s) => { s.widgets[id].collapsed = !s.widgets[id].collapsed; })),
    { class: 'icon-button collapse', 'aria-expanded': String(!collapsed) }),
    iconButton('close', t('removeWidget'), () => guard(async () => {
      const name = title.textContent;
      const shared = store.alsoIn(id).length > 0;
      if (def.confirmRemove && !shared && await store.hasData(id)) {
        const confirmed = await formDialog({
          title: t('removeWidget'), content: [h('p', {}, t(def.confirmRemove))], submit: t('delete'),
        });
        if (!confirmed) return;
      }
      const restore = await store.removeWidget(id);
      toast(t(shared ? 'widgetRemovedHere' : 'widgetRemoved', name), { label: t('undo'), run: restore });
    })));
  const el = h('section', {
    class: `widget type-${widget.type}${widget.header || collapsed ? '' : ' bare'}${collapsed ? ' collapsed' : ''}`,
    dataset: { id },
    'aria-label': title.textContent,
  }, header, body, h('div', { class: 'resizer', title: t('resize'), onpointerdown: (e) => startResize(e, id) }),
    def.scrollable ? heightHandle(id) : '');
  sizes.observe(el);

  draggable(header, (event) => startDrag(event, el), el);

  const ctx = {
    id,
    body,
    config: widget.config,
    data: {
      get: () => store.getData(id),
      set: (value) => store.setData(id, value),
      setLate: (value) => store.setDataLate(id, value),
      onChange: (fn) => store.onDataChanged(id, fn),
    },
    setTitle: (text) => {
      if (widget.title) return;
      title.textContent = text;
      el.setAttribute('aria-label', text);
    },
    replaceFolders: store.replaceFolders,
    setActions: (...els) => actions.replaceChildren(...els),
    openSettings: () => openWidgetSettings(id),
    board: { showSpot, add: addAt },
    minimize: () => guard(() => minimize(id)),
    focusMode: (options) => enterFocus({ source: () => el, minimize: () => toPill(id, 'focus'), ...options }),
  };
  const ready = guard(async () => {
    let cleanup;
    try {
      cleanup = await def.render(ctx);
    } catch (error) {
      if (!(error instanceof LockedError)) throw error;
      body.replaceChildren(h('div', { class: 'notice bad' }, icon('warning'), h('span', {}, error.message)));
    }
    if (!cleanup) return;
    if (alive) cleanups.push(cleanup);
    else cleanup();
  });

  return {
    el,
    json: contentKey(widget),
    collapsed,
    bare: !widget.header, // only shows its header while collapsed
    ready, // resolves once the content is there
    destroy: () => { alive = false; cleanups.forEach((fn) => fn()); sizes.unobserve(el); el.remove(); },
  };
}

/* ---------- Minimized widgets ---------- */

let pill = null; // { id, el, json, ready, destroy } of the minimized widget in the toolbar

/** Shows the first minimized widget of the board, as all of them would show the same timer. */
function showPill(widgets) {
  const widget = widgets.find((w) => w.minimized);
  const json = widget && JSON.stringify(widget);
  if (pill?.json === json) return;
  pill?.destroy();
  pill = null;
  if (!widget) return;
  const { id, config, minimized, title, type } = widget;
  const def = WIDGETS[type];
  const el = h('div', { class: `pill type-${type}`, role: 'group', 'aria-label': title || t(def.label) });
  const open = () => guard(() => morph(el, () => fromPill(id), { glide: true }));
  const focusMode = (options) => enterFocus({ source: () => el, back: () => fromPill(id), minimize: () => toPill(id, 'focus'), ...options });
  let cleanup = null;
  let alive = true;
  const ready = guard(async () => {
    cleanup = await def.pill({ el, config, minimized, open, openSettings: () => openWidgetSettings(id), focusMode });
    if (!alive) cleanup();
  });
  document.querySelector('#toolbar').prepend(el);
  pill = { id, el, json, ready, destroy: () => { alive = false; el.remove(); cleanup?.(); } };
}

/** Both change the board and return the element that is there afterwards. from: what a click opens again. */
async function toPill(id, from) {
  await store.update((s) => { if (s.widgets[id]) s.widgets[id].minimized = from; });
  await pill?.ready;
  return pill?.el;
}
async function fromPill(id) {
  await store.update((s) => { if (s.widgets[id]) delete s.widgets[id].minimized; });
  const entry = mounted.get(id);
  await entry?.ready;
  position();
  entry?.el.scrollIntoView({ block: 'nearest' });
  return entry?.el;
}
async function minimize(id) {
  let target;
  await morph(mounted.get(id)?.el, async () => (target = await toPill(id, 'widget')), { glide: true });
  target?.querySelector('.focus-target')?.focus({ preventScroll: true, focusVisible: false });
}

/* ---------- Board ---------- */

const visibleCount = () => store.columnCount(board.clientWidth, GAP);
const currentLayout = () => preview ?? store.getLayout(visibleCount());
const heightOf = (id) => mounted.get(id)?.el.offsetHeight ?? 0;
const columnStep = (count) => (board.clientWidth + GAP) / count; // column plus gap

/** Tells the stylesheet how wide a scrollbar is. That depends on the system and the zoom level. */
function measureScrollbar() {
  const probe = h('div', { class: 'scrollbar-probe' });
  document.body.append(probe);
  document.documentElement.style.setProperty('--scrollbar', `${probe.offsetWidth - probe.clientWidth}px`);
  probe.remove();
}

/** Moves the widgets to where the arrangement puts them. */
function position() {
  const count = preview ? Number(board.dataset.columns) : visibleCount();
  const items = currentLayout().filter((o) => mounted.has(o.id));
  const step = columnStep(count);
  // Widths first, the heights depend on them.
  for (const { id, col, span, height } of items) {
    const { style, classList } = mounted.get(id).el;
    const sized = height !== undefined && !classList.contains('collapsed') && !classList.contains('folding');
    classList.toggle('sized', sized);
    classList.toggle('window-height', sized && height === 'window');
    style.height = sized && height !== 'window' ? `max(${MIN_HEIGHT}px, var(--max-height) * ${height})` : '';
    style.left = `${col * step}px`;
    style.width = `${span * step - GAP}px`;
    classList.toggle('fixed-width', span === 1 && col === count - 1);
  }
  const { tops, bottoms } = pack(items, count, heightOf, GAP);
  for (const [id, top] of tops) mounted.get(id).el.style.top = `${top}px`;
  // While dragging, the page must not get shorter: it would scroll and move away under the pointer.
  const atLeast = preview ? parseFloat(board.style.minHeight) || 0 : 0;
  board.style.minHeight = `${Math.max(atLeast, ...bottoms)}px`;
  if (held) {
    const { bottom } = held.el.getBoundingClientRect();
    if (bottom < held.y) window.scrollBy(0, bottom - held.y);
  }
}

const sizes = new ResizeObserver(position);

/** Collapses or expands a widget. The widgets below follow, as each step changes its size. */
function fold(entry, collapsed) {
  const { el } = entry;
  const body = el.querySelector('.widget-body');
  const header = el.querySelector('header');
  const button = el.querySelector('.collapse');
  const label = t(collapsed ? 'expand' : 'collapse');
  button.setAttribute('aria-expanded', String(!collapsed));
  button.setAttribute('aria-label', label);
  button.dataset.tip = label;
  entry.collapsed = collapsed;

  const frame = (height) => {
    const { paddingTop, paddingBottom } = height ? getComputedStyle(body) : { paddingTop: '0px', paddingBottom: '0px' };
    return { height: `${height}px`, paddingTop, paddingBottom };
  };
  // Starts from what is visible, also in the middle of a running animation.
  const from = frame(body.hidden ? 0 : body.offsetHeight);
  const headerFrom = el.classList.contains('bare') ? 0 : header.offsetHeight;
  [body, header].forEach((x) => x.getAnimations().forEach((a) => a.cancel()));
  el.classList.remove('folding');
  el.classList.toggle('collapsed', collapsed);
  body.hidden = false;
  // Measured as it will be in the end: without a header, there is another padding and more room.
  el.classList.toggle('bare', entry.bare && !collapsed);
  position();
  const to = frame(collapsed ? 0 : body.offsetHeight);
  el.classList.remove('bare');

  el.classList.add('folding');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const animation = body.animate([from, to], { duration: reduced ? 0 : FOLD_TIME, easing: 'ease-out', fill: 'forwards' });
  if (entry.bare) {
    const headerFrame = (height, opacity) => ({ height: `${height}px`, minHeight: 0, overflow: 'clip', opacity });
    const full = header.offsetHeight;
    header.animate([headerFrame(headerFrom, headerFrom / full), headerFrame(collapsed ? full : 0, collapsed ? 1 : 0)],
      { duration: reduced ? 0 : FOLD_TIME, easing: 'ease-out', fill: 'forwards' });
  }
  position(); // for the first frame, the following ones trigger it by changing the size
  animation.onfinish = () => {
    el.classList.remove('folding');
    body.hidden = collapsed;
    el.classList.toggle('bare', entry.bare && !collapsed);
    animation.cancel();
    header.getAnimations().forEach((a) => a.cancel());
    position();
  };
}

/** Inserts a changed item near its current height. */
function place(items, item, count, y = pack(items, count, heightOf, GAP).tops.get(item.id)) {
  return insertAt(items, item, y, count, heightOf, GAP);
}

/** Brings the page in line with the state and only touches what changed. */
function sync() {
  const { settings, widgets } = store.getState();
  const items = currentLayout();
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.dataset.text = settings.textSize;
  if (!store.isTrial() && store.isLatest()) {
    localStorage.setItem('theme', settings.theme);
    localStorage.setItem('textSize', settings.textSize);
  }
  document.body.dataset.surface = settings.surface;
  document.body.style.setProperty('--cover', `${settings.cover}%`);

  for (const [id, entry] of mounted) {
    if (entry.json === contentKey(widgets[id])) continue;
    entry.destroy();
    mounted.delete(id);
  }

  if (!preview) board.dataset.columns = visibleCount();
  showPill(items.flatMap((o) => widgets[o.id] ?? []));
  items.filter((o) => widgets[o.id] && !widgets[o.id].minimized).forEach(({ id }, index) => {
    if (!mounted.has(id)) mounted.set(id, mount(widgets[id]));
    const { el } = mounted.get(id);
    if (board.children[index] !== el) board.insertBefore(el, board.children[index] ?? null);
  });
  position();
  for (const [id, entry] of mounted) {
    if (entry.collapsed !== widgets[id].collapsed) fold(entry, !entry.collapsed);
  }
  showProfiles();
  document.body.classList.toggle('is-empty', !Object.keys(widgets).length);
  board.dataset.empty = t('emptyBoard');
  guard(applyBackground);
}

/** Brings the button with the profiles up to date. It only exists if there are several. */
function showProfiles() {
  const profiles = store.getProfiles();
  const now = profiles.find((p) => p.current);
  if (showProfiles.shown && showProfiles.shown !== now.id) window.scrollTo(0, 0);
  showProfiles.shown = now.id;
  const state = JSON.stringify(profiles);
  if (showProfiles.last === state) return;
  showProfiles.last = state;
  const button = document.querySelector('#profile-button');
  const menu = document.querySelector('#profile-menu');
  button.hidden = profiles.length < 2;
  const name = h('span', {}, now.name);
  button.replaceChildren(icon(now.icon), name, icon('chevron'));
  button.setAttribute('aria-label', t('profileSwitch', now.name));
  const { platform } = navigator.userAgentData;
  const key = { Linux: null, macOS: '⌥' }[platform]; // Chrome on Linux uses these keys for its tabs
  menu.replaceChildren(...profiles.map((p, i) => h('button', {
    type: 'button', 'aria-current': p.current && 'true', onclick: () => { menu.hidePopover(); switchProfile(p.id); },
  }, icon(p.icon), h('span', { class: 'profile-name' }, p.name), i < 9 && key !== null && h('kbd', {}, `${key ?? 'Alt+'}${i + 1}`))),
  h('hr'),
  h('button', { type: 'button', onclick: () => { menu.hidePopover(); guard(() => openBoardSettings('profiles')); } },
    icon('settings'), t('profileManage')));
}

const switchProfile = (id) => guard(() => store.switchTo(id));

/** Brings a widget into view, also from another profile. line: the one to show in a note. */
async function showWidget(id, profileId, line, part) {
  leaveFocus();
  if (!mounted.has(id)) await store.switchTo(profileId);
  if (!mounted.has(id)) return;
  if (store.getState().widgets[id].collapsed) await store.update((s) => { s.widgets[id].collapsed = false; });
  const { el } = mounted.get(id);
  // The content is read and the widget expands first.
  await new Promise((resolve) => { setTimeout(resolve, FOLD_TIME + 60); });
  if (!el.isConnected) return;
  el.dispatchEvent(new CustomEvent('reveal', { detail: part }));
  const lines = [...el.querySelectorAll('.note-view [data-line]')].filter((x) => Number(x.dataset.line) <= line);
  (lines.at(-1) ?? el).scrollIntoView({ block: el.offsetHeight < window.innerHeight && !lines.length ? 'nearest' : 'center' });
  el.classList.remove('found');
  el.addEventListener('animationend', () => el.classList.remove('found'), { once: true });
  el.classList.add('found');
}

const canSearch = () => store.isLoaded() && !preview && !document.querySelector('dialog[open]:not(.quick-search)');
function openSearch() {
  if (!canSearch()) return;
  document.querySelectorAll('.menu:popover-open').forEach((menu) => menu.hidePopover());
  quickSearch(showWidget);
}

/** Alt+K normally arrives through background.js, here only if the browser has not assigned it. Ctrl+K is common, too. */
document.addEventListener('keydown', (event) => {
  const { altKey, ctrlKey, metaKey, shiftKey } = event;
  if (event.code !== 'KeyK' || shiftKey || event.repeat || event.defaultPrevented) return;
  if ([altKey, ctrlKey, metaKey].filter(Boolean).length !== 1) return;
  if (altKey && navigator.userAgentData.platform === 'macOS' && event.target.closest('input, textarea')) return;
  event.preventDefault();
  openSearch();
});

let ownTab = null;
chrome.tabs.getCurrent().then((tab) => { ownTab = tab?.id; });
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message.target !== 'board' || message.tab !== ownTab) return;
  const shown = document.hasFocus();
  if (shown) openSearch();
  respond({
    shown, profile: store.isLoaded() ? store.getProfiles().find((p) => p.current).id : '',
    replaceable: history.length === 1 && !document.querySelector('dialog[open]'), // nothing would be lost with this tab
  });
});

/** Alt+1 to Alt+9 */
document.addEventListener('keydown', (event) => {
  const [, digit] = /^Digit([1-9])$/.exec(event.code) ?? [];
  if (!digit || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat || event.defaultPrevented) return;
  if (preview || !store.isLoaded() || document.querySelector('dialog[open]')) return;
  // On a Mac these keys write characters such as ¡ and ™.
  if (navigator.userAgentData.platform === 'macOS' && event.target.closest('input, textarea')) return;
  const profiles = store.getProfiles();
  const chosen = profiles[digit - 1];
  if (profiles.length < 2 || !chosen) return;
  event.preventDefault();
  document.querySelectorAll('.menu:popover-open').forEach((menu) => menu.hidePopover());
  leaveFocus();
  switchProfile(chosen.id);
});

async function applyBackground() {
  const { accent, background, backgroundColor, gradient, surface, tint } = store.getState().settings;
  const turn = applyBackground.turn = (applyBackground.turn ?? 0) + 1;
  const image = background === 'image' ? await store.getBackgroundImage() : null;
  if (turn !== applyBackground.turn) return; // another background has been chosen meanwhile
  const { style } = document.body;
  style.backgroundColor = background === 'color' ? backgroundColor : '';
  document.body.dataset.background = background;
  if (background === 'color') style.setProperty('--page-color', backgroundColor);
  else style.removeProperty('--page-color');
  // The default background has colors of its own (newtab.css), only paper is plain.
  document.body.classList.toggle('mesh', background === 'color' ? gradient : background === 'default' && surface !== 'paper');
  const value = image ? `url("${image}")` : '';
  if (applyBackground.last !== value) style.backgroundImage = applyBackground.last = value;

  // Paper takes on a little of the color behind it.
  let tone = background === 'color' ? backgroundColor : '';
  if (image && (surface === 'paper' || accent === 'auto')) tone = await imageTone(image);
  if (turn !== applyBackground.turn) return;
  style.setProperty('--tone', tone);
  document.body.classList.toggle('toned', Boolean(tone) && surface === 'paper');

  const colors = accentStyle(accent, background === 'color' ? colorTone(backgroundColor) : tone, surface, tint);
  for (const [name, value] of Object.entries(colors)) document.documentElement.style.setProperty(name, value);
  if (!store.isTrial() && store.isLatest()) localStorage.setItem('accent', JSON.stringify(colors)); // for theme.js

  // What shines through mica and, on paper, through a stack of notes
  style.setProperty('--shade', background === 'color' ? shadeFor(backgroundColor, gradient) : 0);
  const copies = image ? await blurredCopies(image) : null;
  if (turn !== applyBackground.turn) return;
  for (const scheme of ['light', 'dark']) style.setProperty(`--blurred-${scheme}`, copies ? `url("${copies[scheme]}")` : 'none');
}

/* ---------- Moving and resizing widgets ---------- */

function startPreview() {
  board.classList.add('animated');
  preview = store.getLayout(Number(board.dataset.columns));
  return preview;
}

/** Ends a preview, and saves it if the user completed the action. */
async function endPreview(save) {
  const items = preview;
  const count = Number(board.dataset.columns);
  preview = null;
  held = null;
  board.classList.remove('animated');
  if (save) await guard(() => store.update((s) => store.setLayout(s, count, items)));
  else sync();
}

function showPreview(items) {
  if (JSON.stringify(items) === JSON.stringify(preview)) return;
  preview = items;
  position();
}

/**
 * Notes widget whose notes a dragged one would join. x, y: on the board. It is looked for where it would
 * be without the dragged one, as widgets move out of its way. Near its upper and lower edge, that takes a place beside it.
 */
function joinTarget(others, item, count, x, y) {
  const { tops } = pack(others, count, heightOf, GAP);
  const step = columnStep(count);
  for (const { id, col, span } of others) {
    if (!canJoin(item.id, id) || x < col * step || x > (col + span) * step - GAP) continue;
    const top = tops.get(id);
    const height = heightOf(id);
    const edge = clamp(height * 0.2, 12, 40);
    if (y >= top + edge && y <= top + height - edge) return id;
  }
  return null;
}

/** Marks where a new widget would land, null for nowhere. */
function showSpot(point) {
  board.querySelector('.spot')?.remove();
  if (!point) return;
  const count = visibleCount();
  const box = board.getBoundingClientRect();
  const step = columnStep(count);
  const col = clamp(Math.floor((point.x - box.left) / step), 0, count - 1);
  const items = place(store.getLayout(count), { id: 'spot', col, span: 1 }, count, point.y - box.top);
  const spot = h('div', { class: 'spot' });
  Object.assign(spot.style, { left: `${col * step}px`, width: `${step - GAP}px`, top: `${pack(items, count, heightOf, GAP).tops.get('spot') - GAP / 2}px` });
  board.append(spot);
}

function startDrag(event, el) {
  const count = Number(board.dataset.columns);
  const colOffset = Math.floor((event.clientX - el.getBoundingClientRect().left) / columnStep(count));
  const items = startPreview();
  const item = items.find((o) => o.id === el.dataset.id);
  const others = items.filter((o) => o !== item);
  let into = null;
  board.classList.add('moving');
  return {
    parent: board,
    move(x, y) {
      if (!preview) return;
      const box = board.getBoundingClientRect();
      const col = clamp(Math.floor((x - box.left) / columnStep(count)) - colOffset, 0, count - item.span);
      into = joinTarget(others, item, count, x - box.left, y - box.top);
      markJoin(into && mounted.get(into).el);
      el.classList.toggle('joining', into !== null);
      showPreview(into ? others : place(items, { ...item, col }, count, y - box.top));
    },
    async end(dropped) {
      board.classList.remove('moving');
      markJoin(null);
      // It doesn't come back into view before it is removed.
      if (dropped && into) await guard(() => join(item.id, into));
      el.classList.remove('joining');
      if (preview) endPreview(dropped && !into);
    },
  };
}

/** Follows the pointer from a handle and saves the previewed arrangement when it is released. */
function trackHandle(event, items, onMove) {
  event.preventDefault();
  const handle = event.currentTarget;
  handle.setPointerCapture(event.pointerId);
  handle.classList.add('active');
  const end = (e) => {
    handle.classList.remove('active');
    for (const [name, fn] of Object.entries(events)) handle.removeEventListener(name, fn);
    endPreview(e.type === 'pointerup' && preview !== items);
  };
  const events = { pointermove: onMove, pointerup: end, pointercancel: end };
  for (const [name, fn] of Object.entries(events)) handle.addEventListener(name, fn);
}

function startResize(event, id) {
  if (event.button !== 0 || preview) return;
  const count = Number(board.dataset.columns);
  const items = startPreview();
  const item = items.find((o) => o.id === id);
  const y = pack(items, count, heightOf, GAP).tops.get(id);
  held = { el: mounted.get(id).el, y: event.clientY };
  trackHandle(event, items, (e) => {
    const step = columnStep(count);
    const width = e.clientX - board.getBoundingClientRect().left - item.col * step;
    const span = clamp(Math.round(width / step), 1, count - item.col);
    showPreview(span === item.span ? items : place(items, { ...item, span }, count, y));
  });
}

/* ---------- Height ---------- */

/** Highest a widget can get, same as --max-height in newtab.css. */
function maxHeight() {
  const root = getComputedStyle(document.documentElement);
  const space = parseInt(root.getPropertyValue('--board-top')) + parseInt(root.getPropertyValue('--board-bottom'));
  return Math.max(240, window.innerHeight - space);
}

/** Copy of an arrangement with another height (in px) for one widget, null for automatic height. */
function withHeight(items, id, px) {
  const limit = maxHeight();
  let height = px === null ? undefined : clamp(px, MIN_HEIGHT, limit) / limit;
  if (height === 1) {
    // Pulled down all the way: long content then keeps filling the window when its size changes.
    const { el } = mounted.get(id);
    const content = el.querySelector('.widget-body');
    if (el.offsetHeight - content.offsetHeight + content.scrollHeight > limit) height = 'window';
  }
  return items.map((o) => (o.id === id ? { ...o, height } : o));
}

function startHeightResize(event, id) {
  if (event.button !== 0 || preview || event.target.closest('button')) return;
  const items = startPreview();
  const { el } = mounted.get(id);
  const offset = event.clientY - el.getBoundingClientRect().bottom;
  const startY = event.clientY;
  let moved = false;
  trackHandle(event, items, (e) => {
    if (!moved) {
      if (Math.abs(e.clientY - startY) <= 3) return;
      moved = true;
      const limit = maxHeight();
      if (el.offsetHeight > limit) {
        // A long widget shrinks to the window height at once. Bring its lower edge back to the pointer.
        showPreview(withHeight(items, id, limit));
        window.scrollBy(0, el.getBoundingClientRect().bottom + offset - e.clientY);
      }
    }
    showPreview(withHeight(items, id, e.clientY - offset - el.getBoundingClientRect().top));
  });
}

const setHeight = (id, px) => guard(() => store.update((s) => {
  const count = visibleCount();
  store.setLayout(s, count, withHeight(store.getLayout(count), id, px));
}));

/** Strip below a widget: drag to set the height, the button goes back to automatic height. */
function heightHandle(id) {
  const strip = h('div', {
    class: 'height-resizer', role: 'separator', tabindex: 0, 'aria-orientation': 'horizontal', 'aria-label': t('resizeHeight'),
    onpointerdown: (e) => startHeightResize(e, id),
    onkeydown: (e) => {
      const step = { ArrowUp: -20, ArrowDown: 20 }[e.key];
      if (!step || e.target !== strip || preview) return;
      e.preventDefault();
      setHeight(id, heightOf(id) + step).then(() => strip.scrollIntoView({ block: 'nearest' }));
    },
  }, iconButton('close', t('autoHeight'), (event) => {
    // The strip only stays visible if the button was pressed with the keyboard (detail is 0).
    strip.focus({ focusVisible: event.detail === 0 });
    setHeight(id, null);
  }));
  return strip;
}

async function moveByKey(event, id) {
  const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] ?? [];
  if (dx === undefined || preview) return;
  event.preventDefault();
  const count = visibleCount();
  const items = store.getLayout(count);
  const item = items.find((o) => o.id === id);
  const col = clamp(item.col + dx, 0, count - item.span);
  if (dx && col === item.col) return;
  const next = dx ? place(items, { ...item, col }, count) : moveVertically(items, id, dy);
  await guard(() => store.update((s) => store.setLayout(s, count, next)));
  mounted.get(id)?.el.querySelector('.grip').focus();
}

/* ---------- Widget settings ---------- */

async function widgetForm(widget) {
  const def = WIDGETS[widget.type];
  const title = h('input', { type: 'text', value: widget.title, placeholder: t(def.label) });
  const header = checkbox(t('showHeader'), widget.header);

  const readers = {};
  const controls = [];
  for (const f of def.fields) {
    const value = widget.config[f.key];
    if (f.hidden) {
      readers[f.key] = () => value;
    } else if (f.type === 'folder') {
      const picker = await folderPicker({ selected: value });
      controls.push(picker.el);
      readers[f.key] = () => picker.resolve();
    } else if (f.type === 'place') {
      const picker = placePicker(t(f.label), value);
      controls.push(picker.el);
      readers[f.key] = () => picker.resolve();
    } else if (f.type === 'checkbox') {
      const box = checkbox(t(f.label), value);
      controls.push(box.el);
      readers[f.key] = () => box.input.checked;
    } else if (f.type === 'number') {
      const input = h('input', { type: 'number', min: f.min, max: f.max, step: 1, value });
      controls.push(field(t(f.label), input));
      readers[f.key] = () => {
        const number = input.valueAsNumber;
        if (Number.isInteger(number) && number >= f.min && number <= f.max) return number;
        throw new FormError(t('numberInvalid', t(f.label), f.min, f.max));
      };
    } else {
      const list = select(f.options.map(([v, label]) => [v, t(label)]), value);
      controls.push(field(t(f.label), list));
      readers[f.key] = () => list.value;
    }
  }
  return {
    content: [...controls, field(t('title'), title), header.el],
    async values() {
      const config = {};
      for (const [key, read] of Object.entries(readers)) config[key] = await read();
      return {
        title: title.value.trim(),
        header: header.input.checked,
        config,
      };
    },
  };
}

async function openWidgetSettings(id) {
  const widget = store.getState().widgets[id];
  const form = await widgetForm(widget);
  const count = visibleCount();
  const item = store.getLayout(count).find((o) => o.id === id);
  const span = select(Array.from({ length: count }, (_, i) => [i + 1, i + 1]), item.span);
  await formDialog({
    title: t('widgetSettings'),
    content: [h('p', { class: 'hint' }, t(`${WIDGETS[widget.type].label}Long`)), ...form.content, count > 1 && field(t('span'), span)].filter(Boolean),
    submit: t('save'),
    onSubmit: async () => {
      const values = await form.values();
      const newSpan = Number(span.value);
      const col = Math.min(item.col, count - newSpan);
      await store.update((s) => {
        if (!s.widgets[id]) return;
        // Without its header a widget is meant to be seen, not to stay collapsed.
        if (widget.header && !values.header) s.widgets[id].collapsed = false;
        Object.assign(s.widgets[id], values);
        if (newSpan !== item.span) store.setLayout(s, count, place(store.getLayout(count), { ...item, col, span: newSpan }, count));
      });
    },
  });
}

/** Adds a widget where there is most room, or near a point { x, y } of the window. */
async function addWidget(type, point = null) {
  let widget = store.createWidget(type);
  const others = WIDGETS[type].shareable ? store.elsewhere(type) : [];
  if (others.length) {
    const which = select([
      ...others.map((o) => [o.widget.id, `${o.widget.title || t(WIDGETS[type].label)} (${o.profiles.join(', ')})`]),
      ['new', t('shareNew')]], others[0].widget.id);
    const confirmed = await formDialog({
      title: t('addWidget'),
      content: [h('p', {}, t('shareText')), field(t('shareWhich'), which)],
      submit: t('add'),
    });
    if (!confirmed) return;
    widget = others.find((o) => o.widget.id === which.value)?.widget ?? widget;
  }
  if (WIDGETS[type].fields.some((f) => f.type === 'folder')) {
    const form = await widgetForm(widget);
    const confirmed = await formDialog({
      title: t('addWidget'),
      content: form.content,
      submit: t('add'),
      onSubmit: async () => { widget = { ...widget, ...await form.values() }; },
    });
    if (!confirmed) return;
  }
  await insertWidget(widget, point);
}

/** Adds a widget with content at a window position. Resolves to its id. */
async function addAt(type, content, point) {
  const widget = store.createWidget(type);
  await store.setData(widget.id, content);
  await insertWidget(widget, point);
  return widget.id;
}

async function insertWidget(widget, point) {
  const count = visibleCount();
  const items = store.getLayout(count);
  const item = { id: widget.id, col: 0, span: 1 };
  let next;
  if (point) {
    const box = board.getBoundingClientRect();
    item.col = clamp(Math.floor((point.x - box.left) / columnStep(count)), 0, count - 1);
    next = place(items, item, count, point.y - box.top);
  } else {
    const { bottoms } = pack(items, count, heightOf, GAP);
    item.col = bottoms.indexOf(Math.min(...bottoms));
    next = [...items, item];
  }
  await store.update((s) => {
    s.widgets[widget.id] = widget;
    store.setLayout(s, count, next);
  });
  const { el } = mounted.get(widget.id);
  el.scrollIntoView({ block: 'nearest' });
  el.classList.add('added');
}

/* ---------- Start ---------- */

const widgetButtons = (onPick) => h('div', { class: 'widget-list' }, Object.values(WIDGETS).map((def) => {
  const about = t(`${def.label}Short`);
  return h('button', { type: 'button', onclick: () => onPick(def.type), 'aria-label': t(def.label), 'aria-description': about },
    icon(def.icon), h('span', {}, t(def.label), h('small', {}, about)));
}));

/** Shows the key the user has set in the browser. */
async function menuShortcut(el) {
  const command = (await chrome.commands.getAll()).find((c) => c.name === 'quick-search');
  if (command?.shortcut) el.textContent = command.shortcut;
}

/** Right-clicking the background offers new widgets, which land where the click was. */
function buildContextMenu() {
  let point;
  const pick = (action) => {
    menu.hidePopover();
    guard(action);
  };
  const shortcut = h('kbd', {}, t('quickCtrlK'));
  menuShortcut(shortcut);
  const menu = h('div', { id: 'context-menu', class: 'menu', popover: 'auto', onkeydown: moveInMenu, 'aria-label': t('addWidget') },
    h('p', {}, t('newWidget')),
    widgetButtons((type) => pick(() => addWidget(type, point))),
    h('hr'),
    h('button', { type: 'button', onclick: () => pick(openSearch) }, icon('search'), t('quickSearch'), shortcut),
    h('button', { type: 'button', onclick: () => pick(() => openBoardSettings()) }, icon('settings'), t('boardSettings')));
  document.body.append(menu);

  const show = () => {
    menu.showPopover();
    menu.style.left = `${Math.max(8, Math.min(point.x, document.documentElement.clientWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(point.y, window.innerHeight - menu.offsetHeight - 8))}px`;
    menu.querySelector('button').focus({ focusVisible: false });
  };
  document.addEventListener('contextmenu', (event) => {
    const { target } = event;
    // The handles for the size lie in the gaps, which belong to the background for the user.
    const isGap = target.matches('.resizer, .height-resizer');
    const background = [document.documentElement, document.body, board, document.querySelector('#toolbar')];
    if (!isGap && !background.includes(target)) return;
    event.preventDefault();
    point = { x: event.clientX, y: event.clientY };
    // Linux and macOS open context menus while the button is still down. Its release would close the menu again.
    if (event.buttons) document.addEventListener('pointerup', () => setTimeout(show), { once: true });
    else show();
  });
}

/** Reminds of a backup in the toolbar, if it is time. */
async function showReminder() {
  const turn = showReminder.turn = (showReminder.turn ?? 0) + 1;
  const text = await isBackupDue() ? await lastExport() : null;
  if (turn !== showReminder.turn) return; // something has changed meanwhile
  const old = document.querySelector('#backup-reminder');
  if (!text) old?.remove();
  if (!text || old) return;
  const reminder = h('div', { id: 'backup-reminder', role: 'status' },
    icon('info'), h('span', { class: 'label', 'data-tip': true }, text),
    h('button', { type: 'button', onclick: () => guard(exportFile) }, t('backupNow')),
    iconButton('close', t('backupLater'), () => guard(async () => {
      await postpone();
      toast(t('backupPostponed'), { label: t('backupOff'), run: () => store.setReminder(0) });
    })));
  if (pill) pill.el.after(reminder);
  else document.querySelector('#toolbar').prepend(reminder);
}

function buildToolbar() {
  const menu = h('div', { id: 'add-menu', class: 'menu', popover: 'auto', onkeydown: moveInMenu }, widgetButtons((type) => {
    menu.hidePopover();
    guard(() => addWidget(type));
  }));
  const profiles = h('div', { id: 'profile-menu', class: 'menu', popover: 'auto', onkeydown: moveInMenu, 'aria-label': t('profileMenu') });
  profiles.addEventListener('beforetoggle', (event) => {
    if (event.newState !== 'open') return;
    const box = document.querySelector('#profile-button').getBoundingClientRect();
    profiles.style.top = `${box.bottom + 6}px`;
    profiles.style.right = `${document.documentElement.clientWidth - box.right}px`;
  });
  document.querySelector('#toolbar').append(
    h('button', { type: 'button', class: 'button', id: 'profile-button', popovertarget: 'profile-menu', hidden: true }),
    iconButton('plus', t('addWidget'), null, { popovertarget: 'add-menu' }),
    iconButton('settings', t('boardSettings'), () => guard(() => openBoardSettings())),
    menu, profiles);
}

// A page restored from the back/forward cache has missed changes made meanwhile.
window.addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });

measureScrollbar();
window.addEventListener('resize', measureScrollbar);
translatePage();
document.title = t('newTab');
buildToolbar();
buildContextMenu();
initTooltips();
guard(async () => {
  const [, wanted] = /^#search=(.*)$/.exec(location.hash) ?? [];
  if (wanted !== undefined) history.replaceState(null, '', location.pathname);
  await store.load(wanted);
  store.onStateChanged(sync);
  sync();
  const remind = () => guard(showReminder);
  store.onStateChanged(remind);
  onBackupChanged(remind);
  remind();
  if (wanted !== undefined) openSearch();
  new ResizeObserver(() => {
    if (Number(board.dataset.columns) === visibleCount()) position();
    else sync();
  }).observe(document.querySelector('#toolbar')); // as wide as the board, but with a constant height
});
