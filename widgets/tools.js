import { h, t, iconButton } from '../lib/dom.js';
import { guard, toast } from '../lib/ui.js';
import * as tools from '../lib/tools.js';

const lang = chrome.i18n.getUILanguage();
const REGEX_TIME = 600; // ms

const copy = (text) => guard(async () => {
  await navigator.clipboard.writeText(text);
  toast(t('copied'));
});
const area = (label, rows = 4, hint = label) => h('textarea', { class: 'tool-text', rows, spellcheck: 'false', 'aria-label': label, placeholder: hint });
const button = (label, onclick, props = {}) => h('button', { type: 'button', class: 'button small', onclick, ...props }, label);
const status = () => h('p', { class: 'tool-status', role: 'status' });

/** List of results, each with a copy button. */
const results = (rows) => h('dl', { class: 'tool-results' }, rows.map(([label, value]) => h('div', {},
  h('dt', {}, label), h('dd', {}, value), iconButton('copy', t('copyNamed', label), () => copy(value)))));

/* Each tool returns its elements and may return a cleanup function. Nothing typed in here is stored. */

function json() {
  const text = area('JSON', 7, t('example', '{"name": "Mia"}'));
  const info = status();
  const check = () => {
    const error = text.value.trim() ? tools.jsonError(text.value) : null;
    info.classList.toggle('bad', Boolean(error));
    info.textContent = error ? t('jsonInvalid', error.line, error.column) : text.value.trim() ? t('jsonValid') : '';
    return !error && text.value.trim() !== '';
  };
  const format = (indent) => {
    if (check()) text.value = tools.formatJson(text.value, indent);
  };
  text.addEventListener('input', check);
  return { elements: [text, info, h('div', { class: 'tool-buttons' },
    button(t('jsonFormat'), () => format('  ')), button(t('jsonMinify'), () => format('')), button(t('copy'), () => copy(text.value)))] };
}

function base64() {
  const plain = area(t('plainText'));
  const encoded = area('Base64');
  const info = status();
  const say = (message) => {
    info.textContent = message;
    info.classList.toggle('bad', Boolean(message));
  };
  plain.addEventListener('input', () => {
    encoded.value = tools.encodeBase64(plain.value);
    say('');
  });
  encoded.addEventListener('input', () => {
    try {
      plain.value = tools.decodeBase64(encoded.value);
      say('');
    } catch (error) {
      plain.value = '';
      say(t(error instanceof TypeError ? 'base64Binary' : 'base64Invalid'));
    }
  });
  const block = (el) => h('div', { class: 'tool-copy' }, el, iconButton('copy', t('copyNamed', el.getAttribute('aria-label')), () => copy(el.value)));
  return { elements: [block(plain), block(encoded), info] };
}

/** Time from now in words, such as "in 3 hours". */
const fromNow = (date) => new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(...tools.distance(date.getTime() - Date.now()));

function jwt() {
  const text = area(t('jwtInput'), 5);
  const info = status();
  const output = h('div', { class: 'tool-panel' });
  const block = (label, json) => h('div', {}, h('p', { class: 'tool-status' }, label),
    h('div', { class: 'tool-copy' }, h('pre', { class: 'tool-code' }, json), iconButton('copy', t('copyNamed', label), () => copy(json))));
  const update = () => {
    const token = tools.parseJwt(text.value);
    output.replaceChildren();
    const say = (message, bad = false) => {
      info.textContent = message;
      info.classList.toggle('bad', bad);
    };
    if (!token) return say(text.value.trim() ? t('jwtInvalid') : '', true);
    if (token.encrypted) return say(t('jwtEncrypted'), true);
    const [expires, starts, issued] = ['exp', 'nbf', 'iat'].map((name) => tools.claimDate(token.claims[name]));
    if (expires && expires <= Date.now()) say(t('jwtExpired', fromNow(expires)), true);
    else if (starts && starts > Date.now()) say(t('jwtNotYet', fromNow(starts)), true);
    else say(expires ? t('jwtExpires', fromNow(expires)) : t('jwtNoExpiry'));
    const format = (date) => new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'medium' }).format(date);
    const times = [[t('jwtIssued'), issued], [t('jwtFrom'), starts], [t('jwtUntil'), expires]].filter(([, date]) => date);
    if (times.length) output.append(results(times.map(([label, date]) => [label, format(date)])));
    output.append(block('Header', token.header), block('Payload', token.payload), h('p', { class: 'tool-status' }, t('jwtUnchecked')));
  };
  text.addEventListener('input', update);
  return { elements: [text, info, output] };
}

function generator() {
  const check = (label, checked) => {
    const input = h('input', { type: 'checkbox', checked, onchange: () => newPassword() });
    return { input, el: h('label', { class: 'check' }, input, label) };
  };
  const length = h('input', { type: 'range', min: 8, max: 64, value: 20, 'aria-label': t('passwordLength') });
  const shown = h('output', {});
  const upper = check(t('passwordUpper'), true);
  const digits = check(t('passwordDigits'), true);
  const symbols = check(t('passwordSymbols'), true);
  const unambiguous = check(t('passwordUnambiguous'), false);
  const password = h('output', { class: 'tool-text tool-password', 'aria-label': t('password') });
  const strength = status();
  const uuids = h('div', {});
  function newPassword() {
    const { text, bits } = tools.password({ length: Number(length.value), upper: upper.input.checked, digits: digits.input.checked, symbols: symbols.input.checked, unambiguous: unambiguous.input.checked });
    password.textContent = text;
    shown.textContent = length.value;
    strength.textContent = t(bits < 60 ? 'passwordWeak' : bits < 80 ? 'passwordGood' : 'passwordStrong', bits);
  }
  const newUuids = () => uuids.replaceChildren(results([['UUID v4', crypto.randomUUID()], ['UUID v7', tools.uuid7()]]));
  length.addEventListener('input', newPassword);
  newPassword();
  newUuids();
  return { elements: [
    h('div', { class: 'tool-copy' }, password, iconButton('copy', t('copyNamed', t('password')), () => copy(password.textContent))),
    strength,
    h('div', { class: 'field' }, h('span', {}, t('passwordLength')), h('div', { class: 'range' }, length, shown)),
    h('div', { class: 'password-options' }, upper.el, digits.el, symbols.el, unambiguous.el),
    h('div', { class: 'tool-buttons' }, button(t('passwordNew'), newPassword)),
    h('p', { class: 'tool-status size-title' }, 'UUID'),
    uuids, h('p', { class: 'tool-status' }, t('uuidHint')),
    h('div', { class: 'tool-buttons' }, button(t('uuidNew'), newUuids))] };
}

function url() {
  const text = area(t('urlInput'));
  const info = status();
  const output = h('div', { class: 'tool-panel' });
  const say = (message, bad = false) => {
    info.textContent = message;
    info.classList.toggle('bad', bad);
  };
  const update = () => {
    say('');
    const parsed = tools.parseUrl(text.value);
    output.replaceChildren();
    if (!parsed) return; // any text may be encoded, it doesn't have to be an address
    const { url: address, params, clean } = parsed;
    if (address) {
      const parts = [[t('urlHost'), address.host], [t('urlPath'), address.pathname], [t('urlHash'), address.hash.slice(1)]];
      output.append(results(parts.filter(([, value]) => value && value !== '/')));
    }
    if (params.length) output.append(h('p', { class: 'tool-status' }, t('urlParams', params.length)), results(params));
    if (clean) output.append(results([[t('urlClean'), clean]]));
  };
  const convert = (fn) => {
    try {
      text.value = fn(text.value);
      update();
    } catch {
      say(t('urlEscapes'), true);
    }
  };
  text.addEventListener('input', update);
  return { elements: [text, h('div', { class: 'tool-buttons' },
    button(t('urlEncode'), () => convert(encodeURIComponent)), button(t('urlDecode'), () => convert(decodeURIComponent)),
    button(t('copy'), () => copy(text.value))), info, output] };
}

function size() {
  const input = (label, value) => h('input', { type: 'text', inputmode: 'decimal', class: 'tool-text', 'aria-label': label, value });
  const labelled = (label, el) => h('label', { class: 'field' }, h('span', {}, label), el);
  const px = input('px', '16');
  const rem = input('rem', '1');
  const base = input(t('sizeBase'), '16');
  const fluid = { from: input(t('sizeFrom'), '16'), to: input(t('sizeTo'), '24'), minWidth: input(t('sizeMinWidth'), '360'), maxWidth: input(t('sizeMaxWidth'), '1280') };
  const info = status();
  const output = h('div', {});
  const read = (el) => {
    const number = tools.parseNumber(el.value);
    el.classList.toggle('bad', Number.isNaN(number));
    return number;
  };
  const baseSize = () => {
    const number = read(base);
    base.classList.toggle('bad', !(number > 0));
    return number > 0 ? number : NaN;
  };
  const link = (from, to, factor) => {
    const result = read(from) * factor(baseSize());
    if (Number.isNaN(result)) return;
    to.value = tools.trim(result);
    to.classList.remove('bad');
  };
  const update = () => {
    const values = Object.fromEntries(Object.entries(fluid).map(([key, el]) => [key, read(el)]));
    const all = { ...values, base: baseSize() };
    const css = Object.values(all).some(Number.isNaN) ? undefined : tools.fluidSize(all);
    info.textContent = css === null ? t('sizeSameWidth') : css === undefined ? t('sizeInvalid') : '';
    info.classList.toggle('bad', !css);
    output.replaceChildren(...(css ? [results([['clamp()', css]])] : []));
  };
  px.addEventListener('input', () => link(px, rem, (b) => 1 / b));
  rem.addEventListener('input', () => link(rem, px, (b) => b));
  base.addEventListener('input', () => {
    link(px, rem, (b) => 1 / b);
    update();
  });
  Object.values(fluid).forEach((el) => el.addEventListener('input', update));
  update();
  return { elements: [
    h('div', { class: 'size-line' }, labelled('px', px), labelled('rem', rem), labelled(t('sizeBase'), base)),
    h('p', { class: 'tool-status size-title' }, t('sizeFluid')),
    h('div', { class: 'size-grid' }, labelled(t('sizeFrom'), fluid.from), labelled(t('sizeTo'), fluid.to),
      labelled(t('sizeMinWidth'), fluid.minWidth), labelled(t('sizeMaxWidth'), fluid.maxWidth)),
    info, output] };
}

function regex() {
  const pattern = h('input', { type: 'text', class: 'tool-text', spellcheck: 'false', 'aria-label': t('regexPattern'), placeholder: t('example', '\\d{4}') });
  const flags = h('input', { type: 'text', class: 'tool-text regex-flags', spellcheck: 'false', 'aria-label': t('regexFlags'), value: 'g' });
  const text = area(t('regexText'));
  const info = status();
  const output = h('div', { class: 'regex-output' });
  let worker = null;
  let timer = null;
  const stop = () => {
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
  };
  const say = (message, bad = false) => {
    info.textContent = message;
    info.classList.toggle('bad', bad);
  };

  const show = (matches) => {
    say(t(matches.length === 1 ? 'matches_one' : 'matches_many', matches.length));
    const marked = [];
    let end = 0;
    matches.forEach((m, i) => {
      marked.push(text.value.slice(end, m.index), h('mark', { class: i % 2 ? 'odd' : null }, m.text));
      end = m.index + m.text.length;
    });
    marked.push(text.value.slice(end));
    const groups = matches.slice(0, 20).flatMap((m, i) => {
      const names = Object.fromEntries(Object.entries(m.names ?? {}).map(([name, value]) => [value, name]));
      return m.groups.map((value, g) => [`${i + 1}.${names[value] ?? g + 1}`, value ?? '–']);
    });
    output.replaceChildren(h('pre', {}, marked), ...(groups.length ? [results(groups)] : []));
  };

  const run = () => {
    stop();
    if (!pattern.value) {
      say('');
      output.replaceChildren();
      return;
    }
    worker = new Worker(chrome.runtime.getURL('regex-worker.js'));
    worker.onmessage = ({ data }) => {
      stop();
      if (data.error) {
        say(data.error, true);
        output.replaceChildren();
      } else {
        show(data.matches);
      }
    };
    timer = setTimeout(() => {
      stop();
      say(t('regexSlow'), true);
      output.replaceChildren();
    }, REGEX_TIME);
    worker.postMessage({ pattern: pattern.value, flags: flags.value.trim(), text: text.value });
  };
  for (const el of [pattern, flags, text]) el.addEventListener('input', run);
  return { elements: [h('div', { class: 'regex-line' }, h('span', {}, '/'), pattern, h('span', {}, '/'), flags), text, info, output], cleanup: stop };
}

const canvas = h('canvas', { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });

/** Any CSS color as [r, g, b], null if it isn't one. A translucent one is laid over the color "under". */
function readColor(value, under = null) {
  if (!CSS.supports('color', value)) return null;
  canvas.clearRect(0, 0, 1, 1);
  for (const fill of [under && tools.toHex(under), value].filter(Boolean)) {
    canvas.fillStyle = fill;
    canvas.fillRect(0, 0, 1, 1);
  }
  return [...canvas.getImageData(0, 0, 1, 1).data.slice(0, 3)];
}

/** Button that takes a color from the screen, false if the browser can't. */
const dropper = (onPick, label = t('colorPick')) => 'EyeDropper' in window && iconButton('dropper', label, () => guard(async () => {
  try {
    onPick((await new EyeDropper().open()).sRGBHex);
  } catch (error) {
    if (error.name !== 'AbortError') throw error; // cancelled with Escape
  }
}));

/** Rounds down, so that 4.49 isn't shown as a passing 4.5. */
const ratioText = (ratio) => `${new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(Math.floor(ratio * 100) / 100)} : 1`;

function contrast() {
  const info = status();
  const output = h('div', { class: 'tool-panel' });
  const sample = h('div', { class: 'contrast-sample' }, h('span', { class: 'large' }, t('contrastLarge')), h('span', {}, t('contrastNormal')));
  const colorField = (label, value) => {
    const picker = h('input', { type: 'color', 'aria-label': t('contrastPicker', label), value });
    const text = h('input', { type: 'text', class: 'tool-text', spellcheck: 'false', 'aria-label': label, value });
    const set = (color) => {
      text.value = color;
      update();
    };
    picker.addEventListener('input', () => set(picker.value));
    text.addEventListener('input', () => update());
    const el = h('div', { class: 'field' }, h('span', {}, label), h('div', { class: 'color-line' }, picker, text, dropper(set, t('contrastDropper', label))));
    return { el, text, picker, set };
  };
  const front = colorField(t('contrastText'), '#56635f');
  const back = colorField(t('contrastBackground'), '#ffffff');

  function update() {
    const under = readColor(back.text.value.trim(), [255, 255, 255]);
    const over = under && readColor(front.text.value.trim(), under);
    front.text.classList.toggle('bad', !readColor(front.text.value.trim()));
    back.text.classList.toggle('bad', !under);
    info.textContent = over ? '' : t('colorInvalid');
    info.classList.toggle('bad', !over);
    sample.hidden = !over;
    output.replaceChildren();
    if (!over) return;
    front.picker.value = tools.toHex(over);
    back.picker.value = tools.toHex(under);
    sample.style.color = tools.toHex(over);
    sample.style.background = tools.toHex(under);

    const ratio = tools.contrast(over, under);
    const verdict = (wanted) => h('td', { class: ratio >= wanted ? 'pass' : 'fail' }, t(ratio >= wanted ? 'contrastPass' : 'contrastFail'));
    const row = (label, aa, aaa) => h('tr', {}, h('th', { scope: 'row' }, label), verdict(aa), aaa ? verdict(aaa) : h('td', {}, '–'));
    output.append(
      h('p', { class: 'contrast-ratio' }, ratioText(ratio)),
      h('table', { class: 'contrast-table' },
        h('tr', {}, h('td', {}), h('th', { scope: 'col' }, 'AA'), h('th', { scope: 'col' }, 'AAA')),
        row(t('contrastNormal'), 4.5, 7), row(t('contrastLarge'), 3, 4.5), row(t('contrastParts'), 3)));
    const suggestions = [['AA', 4.5], ['AAA', 7]].flatMap(([level, wanted]) => {
      if (ratio >= wanted) return [];
      // White text can't get any lighter, then only another background helps.
      return [['contrastForText', tools.reachContrast(over, under, wanted)], ['contrastForBackground', tools.reachContrast(under, over, wanted, true)]]
        .flatMap(([label, better]) => (better ? [[t(label, level), tools.toHex(better)]] : []));
    });
    if (suggestions.length) output.append(h('p', { class: 'tool-status contrast-better' }, t('contrastSuggestions')), results(suggestions));
  }
  const swap = () => {
    [front.text.value, back.text.value] = [back.text.value, front.text.value];
    update();
  };
  update();
  return { elements: [front.el, back.el, h('div', { class: 'tool-buttons' }, button(t('contrastSwap'), swap)), info, sample, output,
    h('p', { class: 'tool-status' }, t('contrastHint'))] };
}

function color() {
  const picker = h('input', { type: 'color', value: '#12737a', 'aria-label': t('color') });
  const text = h('input', { type: 'text', class: 'tool-text', spellcheck: 'false', 'aria-label': t('colorAny'), placeholder: t('colorAny') });
  const info = status();
  const output = h('div', {});
  const show = (rgb) => {
    picker.value = tools.toHex(rgb);
    const ratio = (other) => ratioText(tools.contrast(rgb, other));
    output.replaceChildren(results([
      ['HEX', tools.toHex(rgb)], ['RGB', tools.toRgb(rgb)], ['HSL', tools.toHsl(rgb)], ['OKLCH', tools.toOklch(rgb)],
    ]), h('p', { class: 'tool-status' }, t('colorContrast', ratio([255, 255, 255]), ratio([0, 0, 0]))));
  };
  picker.addEventListener('input', () => {
    text.value = '';
    info.textContent = '';
    show(readColor(picker.value));
  });
  text.addEventListener('input', () => {
    const rgb = text.value.trim() ? readColor(text.value.trim()) : null;
    info.classList.toggle('bad', !rgb);
    info.textContent = rgb || !text.value.trim() ? '' : t('colorInvalid');
    if (rgb) show(rgb);
  });
  show(readColor(picker.value));
  return { elements: [h('div', { class: 'color-line' }, picker, text,
    dropper((hex) => {
      text.value = '';
      info.textContent = '';
      show(readColor(hex));
    })), info, output] };
}

function time() {
  const text = h('input', { type: 'text', class: 'tool-text', spellcheck: 'false', 'aria-label': t('timeInput'), placeholder: t('timeInput') });
  const info = status();
  const output = h('div', {});
  const update = () => {
    const parsed = tools.parseTime(text.value);
    info.classList.toggle('bad', !parsed);
    info.textContent = parsed ? (parsed.unit ? t('timeUnit', parsed.unit) : '') : text.value.trim() ? t('timeInvalid') : '';
    if (!parsed) {
      output.replaceChildren();
      return;
    }
    const { date } = parsed;
    const format = (timeZone) => new Intl.DateTimeFormat(lang, { dateStyle: 'full', timeStyle: 'medium', timeZone }).format(date);
    output.replaceChildren(results([
      [t('timeLocal'), format()], ['UTC', format('UTC')], ['ISO', date.toISOString()],
      ['Unix (s)', String(Math.floor(date.getTime() / 1000))], ['Unix (ms)', String(date.getTime())],
      [t('timeDistance'), fromNow(date)],
    ]));
  };
  const now = () => {
    text.value = String(Math.floor(Date.now() / 1000));
    update();
  };
  text.addEventListener('input', update);
  now();
  return { elements: [h('div', { class: 'color-line' }, text, button(t('now'), now)), info, output] };
}

const TOOLS = { json: ['JSON', json], base64: ['Base64', base64], jwt: ['JWT', jwt], url: ['URL', url], regex: ['Regex', regex], generator: [t('generatorTool'), generator], size: ['px/rem', size], color: [t('color'), color], contrast: [t('contrastTool'), contrast], time: [t('timeTool'), time] };

export default {
  type: 'tools',
  label: 'widgetTools',
  icon: 'wrench',
  header: true,
  scrollable: true,
  fields: [],
  async render({ body, data }) {
    const stored = (await data.get())?.tool;
    const panels = {}; // built when first shown, kept so that switching doesn't lose anything
    const tabs = h('div', { class: 'tool-tabs', role: 'tablist' });
    // Takes the place of the tabs if they need more than two lines
    const select = h('select', { class: 'tool-select', 'aria-label': t('toolChoose'), onchange: () => choose(select.value) },
      Object.entries(TOOLS).map(([name, [label]]) => h('option', { value: name }, label)));
    const panel = h('div', { class: 'tool-panel', role: 'tabpanel' });

    const used = new Set(); // tools something was typed into
    let current;

    const show = (name) => {
      current = name;
      panels[name] ??= TOOLS[name][1]();
      panel.replaceChildren(...panels[name].elements);
      select.value = name;
      for (const tab of tabs.children) {
        const active = tab.dataset.tool === name;
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
      }
    };
    const choose = (name) => {
      show(name);
      guard(() => data.set({ tool: name }));
    };
    tabs.append(...Object.entries(TOOLS).map(([name, [label]]) => h('button', { type: 'button', role: 'tab', dataset: { tool: name }, onclick: () => choose(name) }, label)));
    tabs.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      const names = Object.keys(TOOLS);
      const next = names.at((names.indexOf(document.activeElement.dataset.tool) + step) % names.length);
      choose(next);
      tabs.querySelector(`[data-tool="${next}"]`).focus();
    });
    /** Puts the open tool back to how it was at first. What was in it can be brought back. */
    const reset = () => {
      const name = current;
      const old = panels[name];
      old.cleanup?.();
      delete panels[name];
      show(name);
      panel.querySelector('textarea, input:not([type="color"])').focus();
      if (!used.delete(name)) return;
      toast(t('toolWasReset', TOOLS[name][0]), {
        label: t('undo'),
        run: () => {
          panels[name].cleanup?.();
          panels[name] = old;
          used.add(name);
          show(current);
        },
      });
    };
    panel.addEventListener('input', () => used.add(current));
    const head = h('div', { class: 'tool-head' }, tabs, select, iconButton('restart', t('toolReset'), reset));
    body.append(head, panel);

    /** The chosen tab is bold and so a bit wider. Tries each one, so that choosing a tool never swaps tabs and list. */
    const fit = () => {
      if (!tabs.offsetWidth) return; // collapsed
      const all = [...tabs.children];
      const lines = all.map((chosen) => {
        for (const tab of all) tab.style.fontWeight = tab === chosen ? 600 : 400;
        return new Set(all.map((tab) => tab.offsetTop)).size;
      });
      for (const tab of all) tab.style.fontWeight = '';
      head.classList.toggle('as-list', Math.max(...lines) > 2);
    };
    const sizes = new ResizeObserver(fit); // the tabs also change with the size of the text
    sizes.observe(tabs);
    show(Object.hasOwn(TOOLS, stored) ? stored : 'json');
    return () => {
      sizes.disconnect();
      Object.values(panels).forEach((p) => p.cleanup?.());
    };
  },
};
