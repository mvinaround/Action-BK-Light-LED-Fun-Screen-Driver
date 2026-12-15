import { downloadFile } from './debug.js';

const storageKey = 'pixel-sign-saved-presets-v1';
const format = 'pixel-sign-studio-preset';
const maxFileSize = 32 * 1024 * 1024;
const byId = id => document.getElementById(id);
const nameOf = value => String(value ?? '').trim().slice(0, 60);

export function createPresetLibrary({ current, load, validate }) {
  const nameInput = byId('preset-name');
  const select = byId('saved-scene-preset');
  const fileInput = byId('scene-preset-file');
  const status = byId('preset-status');
  const loadButton = byId('load-scene-preset');
  const removeButton = byId('remove-scene-preset');
  let presets = [];
  let importing = false;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved)) presets = saved;
  } catch {}

  function message(text, error = false) {
    status.hidden = !text;
    status.textContent = text;
    status.toggleAttribute('data-error', error);
  }
  function selected() {
    return select.value ? presets[Number(select.value)] : undefined;
  }
  function sync(index = -1) {
    select.replaceChildren(new Option(presets.length ? 'Select a preset' : 'No saved presets', ''),
      ...presets.map((entry, position) => new Option(entry.name, String(position))));
    select.value = index < 0 ? '' : String(index);
    loadButton.disabled = removeButton.disabled = !selected();
  }
  function persist(next) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      presets = next;
      return true;
    } catch {
      message('Could not save this preset. Local storage may be full or unavailable.', true);
      return false;
    }
  }
  function entry(name) {
    return { format, version: 1, name, ...current() };
  }

  byId('save-scene-preset').onclick = () => {
    const name = nameOf(nameInput.value);
    if (!name) {
      message('Enter a preset name before saving.', true);
      nameInput.focus();
      return;
    }
    const existing = presets.findIndex(item => item.name.toLowerCase() === name.toLowerCase());
    const next = presets.slice();
    const index = existing < 0 ? next.length : existing;
    next[index] = entry(name);
    if (persist(next)) {
      sync(index);
      message(existing < 0 ? `Saved “${name}”.` : `Updated “${name}”.`);
    }
  };
  byId('export-scene-preset').onclick = () => {
    const name = nameOf(nameInput.value) || 'Untitled design';
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'led-design';
    downloadFile(JSON.stringify(entry(name), null, 2), 'application/json', `${slug}.pixel-preset.json`);
    message(`Exported “${name}”.`);
  };
  byId('import-scene-preset').onclick = () => fileInput.click();
  fileInput.onchange = async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file || importing) return;
    importing = true;
    try {
      if (file.size > maxFileSize) throw new Error('Choose a preset file up to 32 MB.');
      const incoming = JSON.parse(await file.text());
      if (incoming?.format !== format || incoming.version !== 1) throw new Error('Choose a Pixel Sign Studio preset file.');
      const normalized = validate(incoming);
      const base = nameOf(incoming.name) || 'Imported design';
      let name = base;
      let copy = 2;
      while (presets.some(item => item.name.toLowerCase() === name.toLowerCase())) {
        const suffix = ` (${copy++})`;
        name = base.slice(0, 60 - suffix.length) + suffix;
      }
      const next = [...presets, { format, version: 1, name, ...normalized }];
      if (persist(next)) {
        sync(next.length - 1);
        nameInput.value = name;
        message(`Imported “${name}”. Select Load preset to open it.`);
      }
    } catch (error) {
      message(error instanceof SyntaxError ? 'The preset file contains invalid JSON.' : error.message, true);
    } finally { importing = false; }
  };
  select.onchange = () => {
    const item = selected();
    if (item) nameInput.value = item.name;
    loadButton.disabled = removeButton.disabled = !item;
  };
  loadButton.onclick = () => {
    const item = selected();
    if (!item) return;
    try {
      load(validate(item));
      message(`Loaded “${item.name}”.`);
    } catch (error) { message(error.message, true); }
  };
  removeButton.onclick = () => {
    const item = selected();
    if (item && persist(presets.filter(preset => preset !== item))) {
      sync();
      if (nameInput.value === item.name) nameInput.value = '';
      message(`Removed “${item.name}” from this computer.`);
    }
  };
  sync();
}
