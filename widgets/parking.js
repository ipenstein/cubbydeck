import { h, t, icon, iconButton, field, checkbox } from '../lib/dom.js';
import { faviconUrl } from '../lib/bookmarks.js';
import { formDialog, FormError, guard, toast } from '../lib/ui.js';
import * as parking from '../lib/parking.js';

const lang = chrome.i18n.getUILanguage();
const dateText = (at) => new Intl.DateTimeFormat(lang, {
  weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit',
}).format(at);
const count = (n) => t(n === 1 ? 'tabs_one' : 'tabs_many', n);
const nameOf = (session) => session.name || dateText(session.at);
const dot = (color) => {
  const el = h('i', { class: 'group-dot' });
  el.style.background = parking.COLORS[color];
  return el;
};

export default {
  type: 'parking',
  shareable: true,
  label: 'widgetParking',
  icon: 'parking',
  header: true,
  scrollable: true,
  confirmRemove: 'parkingRemove',
  fields: [],
  async render({ body, data: store, id }) {
    let sessions = parking.normalize(await store.get()).sessions;
    let allowed = await parking.hasPermission();
    const open = new Set(sessions.slice(0, 1).map((s) => s.id)); // the latest one is unfolded

    /** Changes the latest stored sessions. The lock covers other tabs. */
    const change = (fn) => navigator.locks.request(`parking:${id}`, async () => {
      const next = parking.normalize(await store.get());
      const result = fn(next.sessions);
      await store.set({ sessions: next.sessions.filter((s) => s.tabs.length) });
      ({ sessions } = parking.normalize(await store.get()));
      paint();
      return result;
    });
    const find = (list, sessionId) => list.find((s) => s.id === sessionId);

    /* ---------- Parking ---------- */

    async function park(tabs, name = '') {
      if (!tabs.length) {
        toast(t('parkingNothing'));
        return;
      }
      const session = { ...await parking.toSession(tabs), name };
      open.clear();
      open.add(session.id);
      await change((list) => list.unshift(session));
      // Close only what can be read back from the storage.
      if (find(sessions, session.id)?.tabs.length !== tabs.length) throw new Error(t('parkingNotSaved'));
      await parking.closeTabs(tabs);
      toast(t('parkingDone', count(tabs.length)), {
        label: t('undo'),
        run: async () => {
          await parking.openSession(session);
          await change((list) => { list.splice(list.findIndex((s) => s.id === session.id) >>> 0, 1); });
        },
      });
    }

    async function choose() {
      const tabs = await parking.parkableTabs();
      if (!tabs.length) {
        toast(t('parkingNothing'));
        return;
      }
      const { groups, tabs: described } = await parking.toSession(tabs);
      const name = h('input', { type: 'text', placeholder: dateText(Date.now()) });
      const boxes = tabs.map((tab, i) => {
        const box = checkbox(tab.title || tab.url, true);
        const group = groups[described[i].group];
        box.el.querySelector('span').className = 'label';
        if (groups.length) box.el.prepend(group ? dot(group.color) : h('i', { class: 'group-dot none' }));
        return box;
      });
      const setAll = (on) => boxes.forEach((b) => { b.input.checked = on; });
      await formDialog({
        title: t('parkingChoose'),
        content: [
          field(t('parkingName'), name),
          h('div', { class: 'checks' },
            h('button', { type: 'button', class: 'button small', onclick: () => setAll(true) }, t('selectAll')),
            h('button', { type: 'button', class: 'button small', onclick: () => setAll(false) }, t('selectNone'))),
          h('div', { class: 'tab-list' }, boxes.map((b) => b.el)),
        ],
        submit: t('parkingPark'),
        onSubmit: async () => {
          const chosen = tabs.filter((_, i) => boxes[i].input.checked);
          if (!chosen.length) throw new FormError(t('parkingChooseOne'));
          await park(chosen, name.value.trim());
        },
      });
    }

    /* ---------- Taking tabs back ---------- */

    async function openAll(session) {
      const failed = await parking.openSession(session);
      await change((list) => {
        const stored = find(list, session.id);
        if (stored) stored.tabs = failed;
      });
      toast(failed.length ? t('parkingFailed', count(failed.length)) : t('parkingOpened', nameOf(session)), {
        label: t('parkingKeep'),
        run: () => change((list) => {
          const index = list.findIndex((s) => s.id === session.id);
          if (index >= 0) list[index] = session;
          else list.unshift(session);
        }),
      });
    }

    /** Takes a tab off the list, with a way back. */
    async function remove(session, index, message, label) {
      const [tab] = session.tabs.slice(index, index + 1);
      await change((list) => {
        const stored = find(list, session.id);
        const at = stored?.tabs.findIndex((x) => x.url === tab.url) ?? -1;
        if (at >= 0) stored.tabs.splice(at, 1);
      });
      toast(message, {
        label,
        run: () => change((list) => {
          const stored = find(list, session.id);
          if (stored) stored.tabs.splice(index, 0, tab);
          else list.unshift({ ...session, tabs: [tab] });
        }),
      });
    }

    async function openOne(session, index) {
      const { url, title } = session.tabs[index];
      await chrome.tabs.create({ url });
      await remove(session, index, t('parkingOpened', title), t('parkingKeep'));
    }

    function editSession(session) {
      const name = h('input', { type: 'text', value: session.name, placeholder: dateText(session.at) });
      formDialog({
        title: t('parkingRename'),
        content: [field(t('parkingName'), name)],
        submit: t('save'),
        onSubmit: () => change((list) => {
          const stored = find(list, session.id);
          if (stored) stored.name = name.value.trim();
        }),
      });
    }

    const removeSession = (session) => guard(async () => {
      const index = await change((list) => {
        const i = list.findIndex((s) => s.id === session.id);
        if (i >= 0) list.splice(i, 1);
        return i;
      });
      toast(t('parkingDeleted', nameOf(session)), {
        label: t('undo'), run: () => change((list) => { list.splice(index, 0, session); }),
      });
    });

    /* ---------- Display ---------- */

    function tabRow(session, tab, index) {
      const link = h('a', {
        class: 'entry', href: tab.url, 'data-tip': true, draggable: 'false',
        onclick: (event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey) return; // the browser opens it, the entry stays
          event.preventDefault();
          guard(() => openOne(session, index));
        },
      }, h('img', { class: 'favicon', src: faviconUrl(tab.url), alt: '', loading: 'lazy' }), h('span', { class: 'label' }, tab.title));
      return h('li', {}, link, iconButton('close', t('parkingRemoveTab'),
        () => guard(() => remove(session, index, t('parkingRemoved', tab.title), t('undo'))), { class: 'icon-button edit' }));
    }

    function sessionView(session) {
      const rows = (group) => session.tabs.flatMap((tab, i) => (tab.group === group ? [tabRow(session, tab, i)] : []));
      const list = (items) => items.length > 0 && h('ul', { class: 'bookmarks view-list' }, items);
      const details = h('details', { open: open.has(session.id), ontoggle: () => {
        if (details.open) open.add(session.id);
        else open.delete(session.id);
      } },
        h('summary', {}, h('strong', { class: 'label' }, nameOf(session)),
          h('span', {}, [count(session.tabs.length), session.name && dateText(session.at)].filter(Boolean).join(' · '))),
        session.groups.map((group, g) => {
          const items = rows(g);
          return items.length > 0 && [h('p', { class: 'group-name' }, dot(group.color), group.title || t('unnamed')), list(items)];
        }).flat(),
        session.groups.length > 0 && rows(null).length > 0 && h('p', { class: 'group-name' }, h('i', { class: 'group-dot none' }), t('parkingNoGroup')),
        list(rows(null)));
      return h('section', { class: 'session', dataset: { session: session.id } }, details, h('div', { class: 'session-actions' },
        iconButton('restore', t('parkingOpenAll'), () => guard(() => openAll(session))),
        iconButton('edit', t('parkingRename'), () => editSession(session)),
        iconButton('close', t('parkingDelete'), () => removeSession(session))));
    }

    const parkButton = h('button', { type: 'button', class: 'button primary', onclick: () => guard(async () => park(await parking.parkableTabs())) });
    const chooseButton = h('button', { type: 'button', class: 'button', onclick: () => guard(choose) }, t('parkingChooseButton'));
    const top = h('div', { class: 'parking-top' });

    async function paintTop() {
      if (!allowed) {
        top.replaceChildren(h('p', {}, t('parkingPermission')), h('button', { type: 'button', class: 'button primary', onclick: () => {
          // Has to be called right in the click, without waiting for anything before.
          parking.askPermission().then((granted) => {
            allowed = granted;
            if (!granted) toast(t('parkingDenied'));
            paintTop();
          }, (error) => toast(t('failed', error.message)));
        } }, t('parkingAllow')));
        return;
      }
      const { length } = await parking.parkableTabs();
      if (!length) {
        top.replaceChildren(h('p', { class: 'none' }, t('parkingNoTabs')));
        return;
      }
      parkButton.replaceChildren(icon('parking'), t('parkingParkCount', count(length)));
      if (!parkButton.isConnected) top.replaceChildren(parkButton, chooseButton);
    }

    const listEl = h('div', {});
    function paint() {
      listEl.replaceChildren(...sessions.map(sessionView));
    }

    body.append(top, listEl);
    await guard(paintTop);
    paint();

    let timer;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => guard(paintTop), 150);
    };
    const events = ['onCreated', 'onRemoved', 'onUpdated', 'onAttached', 'onDetached'];
    events.forEach((name) => chrome.tabs[name].addListener(refresh));
    const stop = store.onChange((value) => {
      ({ sessions } = parking.normalize(value));
      paint();
    });
    return () => {
      clearTimeout(timer);
      stop();
      events.forEach((name) => chrome.tabs[name].removeListener(refresh));
    };
  },
};
