export const t = (key, ...subs) => chrome.i18n.getMessage(key, subs.map(String)) || key;

/** Creates an element. Text is always inserted as text, never as HTML. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'value') el.value = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const PATHS = {
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  chevron: 'M6 9l6 6 6-6',
  back: 'M15 6l-6 6 6 6',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  settings: 'M3 7.5h9M18 7.5h3M3 16.5h3M12 16.5h9M15 4.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM9 13.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  edit: 'M4 20l1-4L16 5l3 3L8 19z',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  shrink: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  folder: 'M3 6h6l2 2h10v11H3z',
  bookmark: 'M6 4h12v16l-6-4-6 4z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4 4',
  calendar: 'M4 6h16v14H4zM4 10.5h16M8.5 3.5V7M15.5 3.5V7',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  next: 'M9 6l6 6-6 6',
  pill: 'M10.5 20.5l10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7zM8.5 8.5l7 7',
  habits: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12.5l2.8 2.8L16 9.5',
  warning: 'M12 4L2.5 20h19zM12 10v4M12 17h.01',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
  cloud: 'M7 19a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18 10.6 4.2 4.2 0 0 1 17.5 19z',
  cloudSun: 'M9 20a3.7 3.7 0 0 1-.3-7.4A5 5 0 0 1 18.5 13.2 3.5 3.5 0 0 1 18 20zM6.2 10.5A4 4 0 1 1 13 6.5M9.5 1v1M3.5 3.3l.8.8M1.5 9h1M15.5 3.3l-.8.8',
  fog: 'M7 14a4 4 0 0 1-.3-8A5.5 5.5 0 0 1 17.5 6.5 3.8 3.8 0 0 1 17 14M4 17.5h16M7 21h10',
  rain: 'M7 15a4 4 0 0 1-.3-8A5.5 5.5 0 0 1 17.5 7.5 3.8 3.8 0 0 1 17 15M8.5 18l-1 3M12.5 18l-1 3M16.5 18l-1 3',
  snow: 'M7 15a4 4 0 0 1-.3-8A5.5 5.5 0 0 1 17.5 7.5 3.8 3.8 0 0 1 17 15M8 18.5h.01M12 18.5h.01M16 18.5h.01M10 21.5h.01M14 21.5h.01',
  storm: 'M7 15a4 4 0 0 1-.3-8A5.5 5.5 0 0 1 17.5 7.5 3.8 3.8 0 0 1 17 15M13 12l-3 5h4l-3 5',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01',
  clipboard: 'M8 5H5v16h14V5h-3M9 3h6v4H9zM8.5 12h7M8.5 16h4.5',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  bell: 'M6 16.5h12c-1.3-1.4-1.5-3-1.5-5.5a4.5 4.5 0 0 0-9 0c0 2.5-.2 4.1-1.5 5.5zM10.3 19.5a1.9 1.9 0 0 0 3.4 0M12 4v2.5',
  timer: 'M12 6a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM12 10v3.5M9.5 2.5h5M18.5 6.5l1.5-1.5',
  play: 'M8 5l11 7-11 7z',
  pause: 'M8.5 5v14M15.5 5v14',
  skip: 'M6 5l10 7-10 7zM19 5v14',
  restart: 'M4.5 12a7.5 7.5 0 1 0 2.5-5.6L4.5 8.5M4.5 4v4.5H9',
  levels: 'M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3',
  waves: 'M3 9c2-3 4-3 6 0s4 3 6 0 4-3 6 0M3 15c2-3 4-3 6 0s4 3 6 0 4-3 6 0',
  stream: 'M9 3c-4 3 3 5 0 8.5s-5 4-2 9.5M16 3c-4 3 3 5 0 8.5s-5 4-2 9.5',
  tree: 'M12 3l5 6h-2.5l4 5h-13l4-5H7zM12 14v7',
  wind: 'M3 9h11a2.7 2.7 0 1 0-2.7-2.7M3 13h15.5a2.5 2.5 0 1 1-2.5 2.5M3 17h7a2 2 0 1 1-2 2',
  fire: 'M12 3c.5 4 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.5 1.5-4 2.5-5 .3 1.5 1 2.3 2 2.5-.5-3 .3-6 1-8.5z',
  cup: 'M5 9h12v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM17 10.5h1.5a2.2 2.2 0 0 1 0 4.5H17M9 3v2.5M13 3v2.5',
  parking: 'M5 4h14v16H5zM10 16.5v-9h2.8a2.6 2.6 0 0 1 0 5.2H10',
  restore: 'M14 5h5v5M19 5l-8 8M17 14v5H5V7h5',
  wrench: 'M14.5 6.5a4 4 0 0 1 5-1.2l-2.7 2.7 1.2 1.2 2.7-2.7a4 4 0 0 1-5.7 4.7L8 18.2A2.1 2.1 0 0 1 5 15.2l7-7a4 4 0 0 1 2.5-1.7z',
  dropper: 'M13 6l5 5M15.5 8.5L7 17l-3 1 1-3 8.5-8.5M14 5l1.5-1.5a2.1 2.1 0 0 1 3 0l2 2a2.1 2.1 0 0 1 0 3L19 10',
  feed: 'M5 5a14 14 0 0 1 14 14M5 11a8 8 0 0 1 8 8M6 18h.01',
  title: 'M5 7.5V5h14v2.5M12 5v14M9 19h6',
  note: 'M5 4h14v11l-5 5H5zM14 20v-5h5',
  layers: 'M12 4l9 4.5-9 4.5-9-4.5zM3 12.5l9 4.5 9-4.5M3 16.5l9 4.5 9-4.5',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  briefcase: 'M3 8h18v12H3zM9 8V5h6v3M3 13h18',
  palette: 'M12 3.5a8.5 8.5 0 0 0 0 17c1.6 0 2.1-1.1 1.6-2.3-.6-1.4.3-2.7 1.9-2.7h2a3 3 0 0 0 3-3c0-5-3.8-9-8.5-9zM7.5 12h.01M9.5 8h.01M14.5 8h.01',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14',
  book: 'M12 6C10 4.5 7 4 3 4v14c4 0 7 .5 9 2 2-1.5 5-2 9-2V4c-4 0-7 .5-9 2zM12 6v14',
  heart: 'M12 20C5 15 3 12 3 9a4.5 4.5 0 0 1 9-1.5A4.5 4.5 0 0 1 21 9c0 3-2 6-9 11z',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z',
  game: 'M7 7h10a5 5 0 0 1 5 5v2a3 3 0 0 1-5.4 1.8L16 15H8l-.6.8A3 3 0 0 1 2 14v-2a5 5 0 0 1 5-5zM7 10v3M5.5 11.5h3M15.5 11.5h.01M18 10.5h.01',
};

export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `icon icon-${name}`);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}

export const iconButton = (name, label, onclick, props = {}) =>
  h('button', { type: 'button', class: 'icon-button', 'data-tip': label, 'aria-label': label, onclick, ...props }, icon(name));

export const field = (label, control) => h('label', { class: 'field' }, h('span', {}, label), control);

export const checkbox = (label, checked) => {
  const input = h('input', { type: 'checkbox' });
  input.checked = checked;
  return { input, el: h('label', { class: 'check' }, input, h('span', {}, label)) };
};

export const select = (options, value) => {
  const el = h('select', {}, options.map(([v, label]) => h('option', { value: v }, label)));
  el.value = value;
  return el;
};

/** Fills all [data-i18n] elements of a static page. */
export function translatePage() {
  document.documentElement.lang = chrome.i18n.getUILanguage();
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
}
