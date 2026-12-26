import { h, t, checkbox, field, select } from './lib/dom.js';
import { formDialog, FormError, toast } from './lib/ui.js';
import * as store from './lib/store.js';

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

async function exportFile() {
  const blob = new Blob([JSON.stringify(await store.exportBoard(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const day = new Date().toLocaleDateString('sv');
  h('a', { href: url, download: `cubbytab-${day}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function importFile(file) {
  const backup = store.parseBackup(await file.text());
  if (!backup) {
    toast(t('importInvalid'));
    return;
  }
  const done = await formDialog({
    title: t('importTitle'),
    content: [h('p', {}, t('importText'))],
    submit: t('replaceBoard'),
    onSubmit: () => store.importBoard(backup),
  });
  if (done) toast(t('importDone'));
}

export async function openBoardSettings() {
  const { settings } = store.getState();
  const hasImage = Boolean(await store.getBackgroundImage());

  const columns = select(
    [['auto', t('columnsAuto')], ...Array.from({ length: store.MAX_COLUMNS }, (_, i) => [i + 1, i + 1])], settings.columns);
  const { min, max } = store.COLUMN_WIDTH;
  const width = h('input', { type: 'number', min, max, step: 10, value: settings.columnWidth });
  const widthField = field(t('columnWidth'), width);
  const theme = select([['system', t('themeSystem')], ['light', t('themeLight')], ['dark', t('themeDark')]], settings.theme);
  const look = select([['quiet', t('lookQuiet')], ['muted', t('lookMuted')], ['strong', t('lookStrong')]], settings.look);
  const surface = select([['solid', t('surfaceSolid')], ['acrylic', t('surfaceAcrylic')],  ['mica', t('surfaceMica')]], settings.surface);
  const opacity = h('input', { type: 'range', min: store.OPACITY.min, max: store.OPACITY.max, step: 5, value: settings.opacity });
  const percent = h('output', {});
  const showPercent = () => { percent.textContent = `${opacity.value} %`; };
  opacity.addEventListener('input', showPercent);
  showPercent();
  const opacityField = field(t('opacity'), h('span', { class: 'range' }, opacity, percent));
  const outline = checkbox(t('outline'), settings.outline);
  const shadow = checkbox(t('shadow'), settings.shadow);
  const background = select([['default', t('bgDefault')], ['color', t('bgColor')], ['image', t('bgImage')]], settings.background);
  const color = h('input', { type: 'color', value: settings.backgroundColor });
  const image = h('input', { type: 'file', accept: 'image/*' });
  const gradient = checkbox(t('gradient'), settings.gradient);
  const colorField = h('div', { class: 'stack' }, field(t('bgColor'), color), gradient.el);
  const imageField = field(t('bgChoose'), image);
  const showFields = () => {
    widthField.hidden = columns.value !== 'auto';
    opacityField.hidden = surface.value !== 'acrylic';
    colorField.hidden = background.value !== 'color';
    imageField.hidden = background.value !== 'image';
  };
  columns.addEventListener('change', showFields);
  surface.addEventListener('change', showFields);
  background.addEventListener('change', showFields);
  showFields();

  const upload = h('input', { type: 'file', accept: '.json,application/json', hidden: true, id: 'import-file' });
  let backupFile = null;
  upload.addEventListener('change', () => {
    backupFile = upload.files[0] ?? null;
    if (backupFile) upload.closest('dialog').close();
  });

  await formDialog({
    title: t('boardSettings'),
    content: [
      field(t('columns'), columns),
      widthField,
      field(t('theme'), theme),
      field(t('look'), look),
      field(t('surface'), surface),
      opacityField,
      h('div', { class: 'checks' }, outline.el, shadow.el),
      field(t('background'), background),
      colorField,
      imageField,
      h('fieldset', { class: 'backup' }, h('legend', {}, t('backup')),
        h('button', { type: 'button', class: 'button', onclick: exportFile }, t('exportFile')),
        h('button', { type: 'button', class: 'button', onclick: () => upload.click() }, t('importFile')),
        upload),
    ],
    submit: t('save'),
    onSubmit: async () => {
      const columnWidth = width.valueAsNumber;
      if (columns.value === 'auto' && !(columnWidth >= min && columnWidth <= max)) {
        throw new FormError(t('columnWidthInvalid', min, max));
      }
      if (background.value === 'image') {
        if (image.files[0]) await store.setBackgroundImage(await readImage(image.files[0]));
        else if (!hasImage) throw new FormError(t('bgMissing'));
      }
      await store.update((s) => {
        Object.assign(s.settings, {
          columns: columns.value === 'auto' ? 'auto' : Number(columns.value),
          columnWidth,
          theme: theme.value,
          look: look.value,
          surface: surface.value,
          opacity: opacity.valueAsNumber,
          outline: outline.input.checked,
          shadow: shadow.input.checked,
          background: background.value,
          backgroundColor: color.value,
          gradient: gradient.input.checked,
        });
      });
    },
  });
  if (backupFile) await importFile(backupFile);
}
