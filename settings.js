import { h, t, checkbox, field, icon, iconButton, select } from './lib/dom.js';
import { formDialog, FormError, guard, tabbed, toast } from './lib/ui.js';
import { daysSinceExport, markSaved, wasProtected } from './lib/backup.js';
import { lockText, PASSWORD_LENGTH, readLocked, unlock } from './lib/locked-file.js';
import * as store from './lib/store.js';
import { ACCENTS, swatchOf } from './lib/accent.js';
import { colorPicker } from './lib/color-picker.js';

const MAX_IMAGE_EDGE = 2560;

/** Scales an image down so it fits into the extension's storage. */
async function readImage(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new FormError(t('bgInvalid'));
  }
  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = h('canvas', { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}

/** When the board was last exported, in words. */
export async function lastExport() {
  const days = await daysSinceExport();
  if (days === null) return t('backupNone');
  return t('backupLast', new Intl.RelativeTimeFormat(chrome.i18n.getUILanguage(), { numeric: 'auto' }).format(-days, 'day'));
}

const passwordInput = (autocomplete) => h('input', { type: 'password', autocomplete });

/** Field with a note at the top right that gets a check mark: { el, mark(met) }. */
function checkedField(label, input, note) {
  const status = h('p', { class: 'field-status', id: `status-${crypto.randomUUID()}` }, icon('check'), h('span', {}, note));
  input.setAttribute('aria-describedby', status.id);
  return {
    el: h('div', { class: 'field-checked' }, field(label, input), status),
    status,
    mark: (met) => status.classList.toggle('met', met),
  };
}

/** Asks whether to protect the backup with a password and saves it as a file. Resolves with false if the user cancels. */
export async function exportFile() {
  const protect = checkbox(t('protect'), await wasProtected());
  const password = passwordInput('new-password');
  const repeat = passwordInput('new-password');
  const first = checkedField(t('password'), password, t('passwordMinimum', PASSWORD_LENGTH));
  const second = checkedField(t('passwordRepeat'), repeat, t('passwordSame'));
  const passwords = h('div', { class: 'stack' }, first.el, second.el, h('p', { class: 'hint' }, t('protectHint')));
  const check = () => {
    const longEnough = password.value.length >= PASSWORD_LENGTH;
    const same = longEnough && repeat.value === password.value;
    first.mark(longEnough);
    second.mark(same);
    second.status.hidden = !same; // nothing to complain about while typing
  };
  passwords.addEventListener('input', check);
  check();
  const readable = h('p', { class: 'hint' }, t('exportReadable'));
  const showFields = () => {
    passwords.hidden = !protect.input.checked;
    readable.hidden = protect.input.checked;
  };
  protect.input.addEventListener('change', () => {
    showFields();
    if (protect.input.checked) password.focus();
  });
  showFields();
  const exported = formDialog({
    title: t('exportTitle'),
    content: [protect.el, readable, passwords],
    submit: t('exportFile'),
    onSubmit: async () => {
      const secret = protect.input.checked ? password.value : null;
      if (secret !== null && secret.length < PASSWORD_LENGTH) throw new FormError(t('passwordShort', PASSWORD_LENGTH));
      if (secret !== null && secret !== repeat.value) throw new FormError(t('passwordDifferent'));
      const board = await store.exportBoard();
      const text = secret === null ? JSON.stringify(board, null, 2) : await lockText(JSON.stringify(board), secret);
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const day = new Date().toLocaleDateString('sv');
      h('a', { href: url, download: `cubbydeck-${day}${secret === null ? '' : '-protected'}.json` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      await markSaved(secret !== null);
      toast(t(secret === null ? 'backupDone' : 'backupDoneProtected'));
    },
  });
  if (protect.input.checked) password.focus();
  return exported;
}

async function importFile(file) {
  const text = await file.text();
  const locked = readLocked(text);
  const backup = store.parseBackup(text);
  if (!backup && !locked) {
    toast(t('importInvalid'));
    return;
  }
  const password = passwordInput('off');
  const done = await formDialog({
    title: t('importTitle'),
    content: [h('p', {}, t('importText')), locked && field(t('importPassword'), password)],
    submit: t('replaceBoard'),
    onSubmit: async () => {
      if (!locked) return store.importBoard(backup);
      const content = await unlock(locked, password.value);
      if (content === null) {
        password.select();
        throw new FormError(t('passwordWrong'));
      }
      const unlocked = store.parseBackup(content);
      if (!unlocked) throw new FormError(t('importInvalid'));
      return store.importBoard(unlocked);
    },
  });
  if (!done) return;
  await markSaved(); // the file holds what is on the board now
  toast(t('importDone'));
}

// Suggestions for the page background: dark ones, light ones, then warm ones
const PAGE_COLORS = [
  ['pageFir', '#2f4a46'], ['pagePetrol', '#1f6f78'], ['pageNight', '#24405e'],
  ['pagePlum', '#4b3a63'], ['pageBerry', '#5f3b50'], ['pageSlate', '#3b444d'],
  ['pageSage', '#cfe3df'], ['pageSky', '#cfdfee'], ['pageLilac', '#ddd5ea'],
  ['pageRose', '#f0d6d6'], ['pageSand', '#ece0cc'], ['pageMist', '#e3e6e8'],
  ['pageCocoa', '#241b15'], ['pagePine', '#1f2a24'], ['pageFig', '#33262f'],
  ['pageTerracotta', '#d9a78c'], ['pageOlive', '#c3cbb0'], ['pageHoney', '#e6cf9f'],
];

/** Suggested colors and a picker for any other. gradient: checkbox, the suggestions show its effect. */
function pageColorPicker(selected, gradient) {
  const input = h('input', { type: 'color', value: selected, 'aria-label': t('colorOwn') });
  const presets = PAGE_COLORS.map(([name, value]) => {
    const radio = h('input', { type: 'radio', name: 'page-color', value, 'aria-label': t(name), 'data-tip': t(name) });
    radio.style.setProperty('--page-color', value);
    radio.addEventListener('change', () => { input.value = value; });
    return radio;
  });
  const mark = () => presets.forEach((radio) => { radio.checked = radio.value === input.value; });
  input.addEventListener('input', mark);
  mark();
  const list = h('div', { class: 'page-colors' }, presets);
  const showGradient = () => list.classList.toggle('with-mesh', gradient.checked);
  gradient.addEventListener('change', showGradient);
  showGradient();
  const set = (value) => { input.value = value; mark(); showGradient(); };
  return { input, set, el: h('fieldset', {}, h('legend', {}, t('bgColor')), list, h('label', { class: 'own-color' }, input, t('colorOwn'))) };
}

/** Accent colors to choose from. The first one follows the background. */
function accentPicker() {
  const radio = (value, swatch) => {
    const label = t(`accent${value[0].toUpperCase()}${value.slice(1)}`);
    const input = h('input', { type: 'radio', name: 'accent', value, 'aria-label': label, ...(value !== 'auto' && { 'data-tip': label }) });
    input.style.setProperty('--swatch', swatch);
    return input;
  };
  const auto = radio('auto', 'conic-gradient(from 30deg, #e5484d, #ffc53d, #30a46c, #0090ff, #8e4ec6, #e5484d)');
  const inputs = [auto, ...Object.keys(ACCENTS).map((name) => radio(name, swatchOf(name)))];
  return {
    el: h('fieldset', {}, h('legend', {}, t('accent')), h('div', { class: 'accents' }, h('label', {}, auto, t('accentAuto')), inputs.slice(1))),
    get value() { return inputs.find((x) => x.checked).value; },
    set(value) { for (const x of inputs) x.checked = x.value === value; },
  };
}

/** Name and icon of a profile: { content, values() }. */
function profileForm(profile) {
  const name = h('input', { type: 'text', value: profile?.name ?? '', maxlength: store.NAME_LENGTH });
  const icons = h('fieldset', { class: 'profile-icons' }, h('legend', {}, t('profileIcon')), store.PROFILE_ICONS.map((value) => {
    const label = t(`icon${value[0].toUpperCase()}${value.slice(1)}`);
    const input = h('input', { type: 'radio', name: 'profile-icon', value, 'aria-label': label });
    input.checked = value === (profile?.icon ?? store.PROFILE_ICONS[0]);
    return h('label', { 'data-tip': label }, input, icon(value));
  }));
  return {
    content: [field(t('profileName'), name), icons],
    values() {
      if (!name.value.trim()) throw new FormError(t('profileNameMissing'));
      return { name: name.value.trim(), icon: icons.querySelector(':checked').value };
    },
  };
}

const editProfile = (profile) => {
  const form = profileForm(profile);
  return formDialog({
    title: t('profileEdit'), content: form.content, submit: t('save'),
    onSubmit: () => store.changeProfile(profile.id, form.values()),
  });
};

/** Resolves with the id of the new profile, null if the user cancels. */
async function createProfile() {
  const { name } = store.getProfiles().find((p) => p.current);
  const form = profileForm();
  const start = select([['copy', t('profileStartCopy', name)], ['empty', t('profileStartEmpty')]], 'copy');
  const hint = h('p', { class: 'hint' }, t('profileStartHint'));
  start.addEventListener('change', () => { hint.style.visibility = start.value === 'copy' ? '' : 'hidden'; });
  let id = null;
  await formDialog({
    title: t('profileNew'), content: [...form.content, field(t('profileStart'), start), hint], submit: t('profileCreate'),
    onSubmit: async () => { id = await store.addProfile({ ...form.values(), copy: start.value === 'copy' }); },
  });
  return id;
}

async function deleteProfile({ id, name }) {
  const confirmed = await formDialog({
    title: t('profileDelete'), content: h('p', {}, t('profileDeleteText', name)), submit: t('delete'),
  });
  if (!confirmed) return false;
  const restore = await store.removeProfile(id);
  if (restore) toast(t('profileDeleted', name), { label: t('undo'), run: restore });
  return true;
}

/** List of the profiles. onLeave: called when the page shows another profile, isChanged: whether settings are unsaved. */
function profileList({ onLeave, onChange, isChanged }) {
  const list = h('ul', { class: 'profiles' });
  const paint = () => {
    const profiles = store.getProfiles();
    list.replaceChildren(...profiles.map((p) => h('li', {},
      icon(p.icon),
      h('span', { class: 'profile-name', 'data-tip': true }, p.name),
      p.current && profiles.length > 1 && h('span', { class: 'profile-active' }, t('profileActive')),
      iconButton('edit', `${t('profileEdit')}: ${p.name}`, () => guard(async () => { if (await editProfile(p)) paint(); })),
      profiles.length > 1 && iconButton('close', `${t('profileDelete')}: ${p.name}`, () => guard(async () => {
        if (!await deleteProfile(p)) return;
        if (p.current) onLeave();
        else paint();
      })))));
    onChange();
  };
  const add = h('button', { type: 'button', class: 'button', onclick: () => guard(async () => {
    const id = await createProfile();
    if (!id) return;
    toast(t('profileCreated', store.getProfiles().find((p) => p.id === id).name));
    // Switching closes the dialog, which must not cost settings that aren't saved yet.
    if (isChanged()) {
      paint();
      return;
    }
    onLeave();
    await store.switchTo(id);
  }) }, icon('plus'), t('profileNew'));
  return { list, add, paint };
}

/** tab: 'look' (default), 'profiles' or 'backup'. The board shows changes at once, saving keeps them. */
export async function openBoardSettings(tab) {
  const { settings } = store.getState();
  let newImage = null; // data URL
  const oldImage = await store.getBackgroundImage();

  const columns = select(
    [['auto', t('columnsAuto')], ...Array.from({ length: store.MAX_COLUMNS }, (_, i) => [i + 1, i + 1])], settings.columns);
  const { min, max } = store.COLUMN_WIDTH;
  const width = h('input', { type: 'number', min, max, step: 10, value: settings.columnWidth });
  const widthField = field(t('columnWidth'), width);
  const theme = select([['system', t('themeSystem')], ['light', t('themeLight')], ['dark', t('themeDark')]], settings.theme);
  const textSize = select([['small', t('textSmall')], ['medium', t('textMedium')], ['large', t('textLarge')]], settings.textSize);
  const accent = accentPicker();
  const surface = select([['mica', t('surfaceMica')], ['paper', t('surfacePaper')]], settings.surface);
  const tint = colorPicker(t('tint'), settings.tint,
    { value: 'accent', label: t('tintAccent'), color: 'var(--accent-fill)' }, null, t('tintNone')); // gray has no hue to take on
  const cover = h('input', { type: 'range', min: store.COVER.min, max: store.COVER.max, step: 5, value: settings.cover });
  const percent = h('output', {});
  const showPercent = () => { percent.textContent = `${cover.value} %`; };
  cover.addEventListener('input', showPercent);
  const coverField = field(t('opacity'), h('span', { class: 'range' }, cover, percent));
  const background = select([['default', t('bgDefault')], ['color', t('bgColor')], ['image', t('bgImage')]], settings.background);
  // The button of the browser would say that no file is chosen, although there is a picture already.
  const image = h('input', { type: 'file', accept: 'image/*', 'aria-label': t('bgChoose'), hidden: true });
  const thumbnail = h('span', { class: 'thumbnail', role: 'img' });
  const imageButton = h('button', { type: 'button', class: 'button', onclick: () => image.click() });
  const imageName = h('span', { class: 'hint', role: 'status' });
  const showImage = (data = newImage ?? oldImage) => {
    thumbnail.hidden = !data;
    thumbnail.style.backgroundImage = data ? `url("${data}")` : '';
    thumbnail.setAttribute('aria-label', t(newImage ? 'bgNew' : 'bgCurrent'));
    imageButton.textContent = t(data ? 'bgOther' : 'bgPick');
    imageName.textContent = image.files[0]?.name ?? '';
  };
  const gradient = checkbox(t('gradient'), settings.gradient);
  const color = pageColorPicker(settings.backgroundColor, gradient.input);
  const colorField = h('div', { class: 'stack' }, color.el, gradient.el);
  const imageField = h('div', { class: 'image-field' }, thumbnail, h('div', {}, imageButton, imageName), image);
  const showFields = () => {
    widthField.hidden = columns.value !== 'auto';
    coverField.hidden = surface.value !== 'mica';
    tint.el.hidden = surface.value !== 'mica'; // paper has colors of its own
    colorField.hidden = background.value !== 'color';
    imageField.hidden = background.value !== 'image';
  };
  columns.addEventListener('change', showFields);
  surface.addEventListener('change', showFields);
  background.addEventListener('change', showFields);

  /** Shows the given appearance in the controls. */
  const fill = (s) => {
    theme.value = s.theme;
    textSize.value = s.textSize;
    accent.set(s.accent);
    surface.value = s.surface;
    tint.set(s.tint);
    cover.value = s.cover;
    showPercent();
    background.value = s.background;
    gradient.input.checked = s.gradient;
    color.set(s.backgroundColor);
    showFields();
  };
  fill(settings);

  const ownLook = checkbox('', store.hasOwnLook());
  const ownLookField = h('div', { class: 'own-look' }, ownLook.el, h('p', { class: 'hint' }, t('profileOwnLookHint')));
  const scope = h('p', { class: 'hint' });
  const showScope = () => {
    const profiles = store.getProfiles();
    const { name } = profiles.find((p) => p.current);
    const several = profiles.length > 1 || ownLook.input.checked;
    ownLook.el.querySelector('span').textContent = t('profileOwnLook', name);
    ownLookField.hidden = !several;
    scope.hidden = !several;
    scope.textContent = ownLook.input.checked ? t('lookScopeOwn', name) : t('lookScopeShared');
  };
  ownLook.input.addEventListener('change', () => {
    if (!ownLook.input.checked) fill(store.sharedSettings());
    showScope();
  });

  const upload = h('input', { type: 'file', accept: '.json,application/json', hidden: true, id: 'import-file' });
  let backupFile = null;
  upload.addEventListener('change', () => {
    backupFile = upload.files[0] ?? null;
    if (backupFile) upload.closest('dialog').close();
  });

  const reminder = select(store.REMINDERS.map((days) => [days, days ? t('backupAfter', days) : t('backupNever')]), settings.backupReminder);
  const last = h('p', { class: 'hint', role: 'status' });
  const showLast = async () => { last.textContent = await lastExport(); };
  await showLast();

  const dialog = () => tabs.el.closest('dialog');
  const profiles = profileList({
    onLeave: () => dialog()?.close(),
    onChange: showScope,
    isChanged: () => newImage !== null || JSON.stringify([values(), ownLook.input.checked]) !== before,
  });
  const tabs = tabbed([
    ['look', t('tabLook'), [
      h('div', { class: 'columns' }, field(t('theme'), theme), field(t('textSize'), textSize)),
      accent.el,
      h('div', { class: 'columns' }, h('div', { class: 'with-tint' }, field(t('surface'), surface), tint.el), coverField),
      h('div', { class: 'columns' }, field(t('columns'), columns), widthField),
      field(t('background'), background), colorField, imageField, scope]], // last, as it can get longer
    ['profiles', t('tabProfiles'), [h('p', {}, t('profileIntro')), profiles.list, profiles.add, ownLookField]],
    ['backup', t('backup'), [
      h('p', {}, t('exportText')),
      h('button', { type: 'button', class: 'button', onclick: () => guard(async () => { await exportFile(); await showLast(); }) }, t('exportFile')),
      last,
      field(t('backupReminder'), reminder),
      h('p', {}, t('importHint')),
      h('button', { type: 'button', class: 'button', onclick: () => upload.click() }, t('importFile')),
      upload]],
  ], tab);

  const validWidth = () => width.valueAsNumber >= min && width.valueAsNumber <= max;
  const values = () => ({
    columns: columns.value === 'auto' ? 'auto' : Number(columns.value),
    columnWidth: validWidth() ? width.valueAsNumber : settings.columnWidth,
    theme: theme.value,
    textSize: textSize.value,
    accent: accent.value,
    surface: surface.value,
    tint: tint.value,
    cover: cover.valueAsNumber,
    background: background.value,
    backgroundColor: color.input.value,
    gradient: gradient.input.checked,
    backupReminder: Number(reminder.value),
  });
  showImage();
  const before = JSON.stringify([values(), ownLook.input.checked]);
  profiles.paint();
  let open = true;
  const tryOut = () => { if (open) store.tryOut({ ...values(), image: newImage, own: ownLook.input.checked }); };
  let reading = null;
  image.addEventListener('change', () => {
    const file = image.files[0];
    newImage = null;
    reading = file ? readImage(file).then((data) => { if (image.files[0] === file) newImage = data; }) : null;
    showImage();
    reading?.then(() => { showImage(); tryOut(); }, () => {}); // saving reports a file that can't be read
  });
  tabs.el.addEventListener('input', tryOut);
  tabs.el.addEventListener('change', tryOut);

  const closed = formDialog({
    title: t('boardSettings'),
    note: t('version', chrome.runtime.getManifest().version),
    className: 'board-settings',
    content: tabs.el,
    submit: t('save'),
    onSubmit: async () => {
      if (columns.value === 'auto' && !validWidth()) {
        tabs.show('look');
        throw new FormError(t('columnWidthInvalid', min, max));
      }
      if (background.value === 'image') {
        try {
          await reading;
          if (!newImage && !oldImage) throw new FormError(t('bgMissing'));
        } catch (error) {
          tabs.show('look');
          throw error;
        }
      }
      await store.saveSettings(values(), { own: ownLook.input.checked, image: background.value === 'image' ? newImage : null });
    },
  });
  if (tab) tabs.focus();
  try {
    await closed;
  } finally {
    open = false;
    store.tryOut(null);
  }
  if (backupFile) await importFile(backupFile);
}
