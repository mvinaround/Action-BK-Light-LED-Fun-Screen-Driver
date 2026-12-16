import { backgroundColorControls, normalizeBackgroundColor } from './background-color.js';
import { attachBackgroundGallery } from './background-gallery.js';
import { attachMediaTools, mediaKinds, mediaDefaults } from './layer-media.js';
import { createPresetLibrary } from './scene-presets.js';
import { shaderGroups } from './shader-library.js';
import { shaders, validateShader } from './shader-background.js';
import { blends, effects, renderScene, classicBackgrounds, textKinds, layerMotions, textRotations } from './scene-render.js';

const byId = id => document.getElementById(id);
const storageKey = 'pixel-sign-scene-v1';
const MAX_LAYERS = 8;
const images = new Map();

function textLayer(text = 'TEXT', overrides = {}) {
  return {
    kind: 'text', text, tracking: 0, slant: 'normal', depth: 4, rotation: 'Spin', 'scale-x': 100, 'scale-y': 100, x: 32, y: 8, size: 12, opacity: 100, visible: true,
    cycles: 1, offset: 0, blend: 'source-over', motion: 'Still', font: 'monospace', weight: 'bold', fill: 'Solid',
    direction: 'horizontal', a: '#f5ffff', b: '#52e7ef', outline: true, ...overrides
  };
}

function design(name) {
  const background = { style: 'Solid', a: '#000000', b: '#453e88', direction: 'diagonal', strength: 100, image: '' };
  const scene = { version: 1, duration: 4, antialias: 'smooth', background, layers: [] };
  if (name === 'echo') {
    background.a = '#090722';
    ['#ff155b', '#00cffc', '#fff4cf'].forEach((a, i) => {
      scene.layers.push(textLayer('ECHO', { a, outline: false, size: 11, motion: 'Figure eight',
        offset: i * 7, blend: 'screen', opacity: i === 2 ? 100 : 75 }));
    });
  } else if (name === 'duet') {
    Object.assign(background, { style: 'Gradient', a: '#401046', b: '#042336' });
    scene.layers.push(textLayer('DAY', { x: 16, size: 11, motion: 'Flutter', cycles: 2, a: '#ffbd44' }),
      textLayer('NITE', { x: 48, size: 11, motion: 'Flutter', cycles: 2, offset: 50, a: '#6dfaff' }));
  } else if (name === 'night') {
    Object.assign(background, { style: 'Sunset drive', a: '#ff782f', b: '#9e24b7', strength: 74 });
    scene.layers.push(textLayer('NIGHT DRIVE', { size: 10, fill: 'Gradient', a: '#fff8d5', b: '#4afff2' }));
  } else if (name === 'signal') {
    Object.assign(background, { style: 'Equalizer', a: '#00b77a', b: '#102d48', strength: 54 });
    scene.layers.push(textLayer('ON AIR', { size: 14, font: 'sans-serif', motion: 'Pulse', a: '#fffae5' }));
  } else if (name === 'orbit') {
    Object.assign(background, { style: 'Starfield', a: '#4cbcff', b: '#1d1957' });
    scene.layers.push(textLayer('DEEP SPACE', { size: 10, motion: 'Drift', fill: 'Gradient', a: '#a495ff', b: '#79e9ee' }));
  }
  return scene;
}

const oneOf = (value, choices, fallback) => choices.includes(value) ? value : fallback;
const number = (value, min, max, fallback) => Number.isFinite(value)
  ? Math.max(min, Math.min(max, value)) : fallback;
const color = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
const text = (value, length) => typeof value === 'string' ? value.slice(0, length) : '';
const directions = ['horizontal', 'vertical', 'diagonal'];
const fonts = ['monospace', 'sans-serif', 'serif', 'Georgia, serif', 'Impact, sans-serif', 'Verdana, sans-serif', 'Courier New, monospace', 'Arial Black, sans-serif'];

function presetImage(value) {
  if (!value) return '';
  if (typeof value !== 'string' || value.length > 200_000 || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error('The preset contains an invalid embedded image.');
  }
  const header = atob(value.slice(22, 54));
  const size = offset => [...header.slice(offset, offset + 4)].reduce((total, byte) => total * 256 + byte.charCodeAt(0), 0);
  if (header.slice(0, 8) !== '\x89PNG\r\n\x1a\n' || size(16) < 1 || size(16) > 128 || size(20) < 1 || size(20) > 128) {
    throw new Error('The preset contains an invalid embedded image.');
  }
  return value;
}

function validatePreset({ scene: source, output }) {
  if (source?.version !== 1 || !source.background || !Array.isArray(source.layers) || source.layers.length > MAX_LAYERS) {
    throw new Error('The preset does not contain a valid composition.');
  }
  const scene = design('blank');
  const bg = source.background;
  const shaderCode = text(bg.shaderCode, 131072);
  scene.duration = number(source.duration, 1, 30, 4);
  scene.antialias = oneOf(source.antialias, ['smooth', 'crisp', 'supersampled'], 'smooth');
  scene.background = {
    style: oneOf(bg.style, ['Solid', 'Gradient', 'Image', 'ShaderToy', ...Object.keys(effects), ...classicBackgrounds], 'Solid'),
    a: color(bg.a, scene.background.a), b: color(bg.b, scene.background.b),
    direction: oneOf(bg.direction, directions, 'diagonal'), strength: number(bg.strength, 0, 100, 100),
    adjustments: normalizeBackgroundColor(bg.adjustments),
    image: presetImage(bg.image), shaderTexture: presetImage(bg.shaderTexture),
    shaderCode, customCode: text(bg.customCode, 131072), shaderName: shaderCode ? (shaders[bg.shaderName] === shaderCode ? bg.shaderName : 'Custom') : 'Warp grid',
    shaderFraming: oneOf(bg.shaderFraming, ['auto', 'native', 'crop', 'stretch'], 'auto'),
    shaderSpeed: number(bg.shaderSpeed, 0, 3, 1),
    shaderStartFrame: Math.round(number(bg.shaderStartFrame, 0, 7500, 0))
  };
  scene.layers = source.layers.map(layer => {
    if (!layer || !['logo', ...textKinds, ...mediaKinds].includes(layer.kind)) throw new Error('The preset contains an unknown layer type.');
    const position = {
      x: number(layer.x, -64, 128, 32), y: number(layer.y, -32, 48, 8), size: number(layer.size, 3, 16, 12),
      opacity: number(layer.opacity, 0, 100, 100), visible: layer.visible !== false,
      cycles: Math.round(number(layer.cycles, 1, 8, 1)),
      offset: number(layer.offset, 0, 100, 0),
      blend: oneOf(layer.blend, blends, 'source-over'),
      motion: oneOf(layer.motion, layerMotions, 'Still')
    };
    if (layer.kind === 'logo') return { kind: 'logo', ...position, name: text(layer.name, 100), image: presetImage(layer.image) };
    if (mediaKinds.includes(layer.kind)) {
      if (!Array.isArray(layer.clip) || layer.clip.length > 300) throw new Error('The preset contains an invalid media clip.');
      return {
        kind: layer.kind, ...position, name: text(layer.name, 100),
        clip: layer.clip.map(item => ({ image: presetImage(item?.image), delay: number(item?.delay, 20, 60000, 100) })),
        'box-width': number(layer['box-width'], 1, 128, 64), 'box-height': number(layer['box-height'], 1, 64, 16),
        zoom: number(layer.zoom, 100, 400, 100), 'crop-x': number(layer['crop-x'], 0, 100, 50),
        'crop-y': number(layer['crop-y'], 0, 100, 50), 'media-speed': number(layer['media-speed'], 25, 300, 100),
        fit: oneOf(layer.fit, ['contain', 'cover', 'stretch'], 'contain'),
        loop: oneOf(layer.loop, ['forward', 'reverse', 'pingpong'], 'forward')
      };
    }
    return textLayer(text(layer.text, 60), {
      kind: layer.kind, ...position, tracking: number(layer.tracking, -2, 6, 0),
      slant: oneOf(layer.slant, ['normal', 'italic'], 'normal'),
      depth: number(layer.depth, 1, 8, 4), rotation: oneOf(layer.rotation, textRotations, 'Spin'),
      font: oneOf(layer.font, fonts, 'monospace'),
      weight: oneOf(layer.weight, ['normal', 'bold'], 'bold'),
      fill: oneOf(layer.fill, ['Solid', 'Gradient'], 'Solid'), direction: oneOf(layer.direction, directions, 'horizontal'),
      a: color(layer.a, '#f5ffff'), b: color(layer.b, '#52e7ef'), outline: layer.outline !== false,
      'scale-x': number(layer['scale-x'], 25, 250, 100), 'scale-y': number(layer['scale-y'], 25, 250, 100)
    });
  });
  return { scene, output };
}

function readScene() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved?.version === 1 && saved.background && Array.isArray(saved.layers) && Number.isFinite(saved.duration)) return saved;
  } catch {}
  return design('night');
}

function loadImage(url) {
  if (!url || images.has(url)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => { images.set(url, image); resolve(); };
    image.onerror = () => reject(new Error('Could not decode this image.'));
    image.src = url;
  });
}

async function prepareImage(file) {
  if (file.size > 20 * 1024 * 1024) throw new Error('Choose an image up to 20 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 128 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/png');
    await loadImage(url);
    return url;
  } finally { bitmap.close(); }
}

function labelFor(layer) {
  return textKinds.includes(layer.kind) ? layer.text.trim() || 'Text' : layer.name || 'Image';
}

export function createSceneEditor(onChange, onShaderScrub, outputControls) {
  let scene = readScene();
  let selected = scene.layers.at(-1);
  let drawPending = false;
  const stack = byId('layers');
  const message = byId('scene-message');
  const shaderCode = byId('shader-code');
  const shaderPreset = byId('shader-preset');
  const shaderStatus = byId('shader-status');
  const shaderSpeed = byId('shader-speed');
  const shaderFraming = byId('shader-framing');
  const shaderSpeedValue = byId('shader-speed-value');
  const shaderStart = byId('shader-start-frame');
  const shaderStartValue = byId('shader-start-value');
  let timelineDelay = 1000 / 12;

  function showTimelinePosition() {
    const index = shaderStart.valueAsNumber;
    shaderStartValue.value = `${index} · ${(index * timelineDelay / 1000).toFixed(2)} s`;
  }

  function shaderFeedback(text = '', error = false) {
    shaderStatus.hidden = !text;
    shaderStatus.textContent = text;
    shaderStatus.classList.toggle('error', error);
  }
  function syncShader() {
    shaderCode.value = scene.background.shaderCode || shaders['Warp grid'];
    shaderPreset.value = scene.background.shaderName || 'Warp grid';
    shaderFraming.value = scene.background.shaderFraming ?? 'auto';
    shaderSpeed.value = scene.background.shaderSpeed ?? 1;
    shaderSpeedValue.value = `${shaderSpeed.valueAsNumber.toFixed(1)}×`;
    byId('shader-clear-texture').hidden = !scene.background.shaderTexture;
    shaderFeedback();
  }

  function report(text = '') {
    message.hidden = !text;
    message.textContent = text;
  }

  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(scene)); }
    catch { report('Local storage is unavailable. This composition will last for this session.'); }
  }

  window.addEventListener('pagehide', () => { if (drawPending) save(); });
  const imageUrls = current => [
    current.background.image, current.background.shaderTexture,
    ...current.layers.flatMap(layer => [layer.image, ...(layer.clip?.map(frame => frame.image) || [])])
  ];

  function changed() {
    if (drawPending) return;
    drawPending = true;
    requestAnimationFrame(() => {
      drawPending = false;
      const used = new Set(imageUrls(scene));
      for (const key of images.keys()) if (!used.has(key)) images.delete(key);
      save();
      refreshBackground();
      onChange();
    });
  }

  const bgFields = ['a', 'b', 'direction', 'strength'];
  const tint = byId('bg-tint');
  const adjustmentLabels = { hue: 'Hue', saturation: 'Saturation', contrast: 'Contrast', gamma: 'Midtones (gamma)', tintAmount: 'Tint strength' };
  const sliders = Object.entries(backgroundColorControls).map(([key, { min, max, initial, unit }]) => {
    const input = document.createElement('input');
    const label = document.createElement('label');
    const output = document.createElement('output');
    const row = document.createElement('div');
    input.type = 'range';
    input.id = `bg-adjust-${key}`;
    input.min = min;
    input.max = max;
    input.value = initial;
    label.htmlFor = input.id;
    label.textContent = adjustmentLabels[key];
    output.htmlFor.add(input.id);
    row.className = 'slider-label';
    row.append(label, output);
    byId('bg-adjustments').append(row, input);
    input.oninput = () => {
      scene.background.adjustments = { ...normalizeBackgroundColor(scene.background.adjustments), [key]: input.valueAsNumber };
      output.value = `${input.value}${unit}`;
      changed();
    };
    return { key, input, output, unit };
  });
  const brightness = byId('bg-strength');
  const showBrightness = () => { byId('bg-strength-value').value = `${brightness.value}%`; };
  brightness.addEventListener('input', showBrightness);
  tint.oninput = () => {
    scene.background.adjustments = { ...normalizeBackgroundColor(scene.background.adjustments), tint: tint.value };
    changed();
  };
  byId('bg-color-reset').onclick = () => {
    scene.background.strength = 100;
    delete scene.background.adjustments;
    syncBackgroundColor();
    changed();
  };

  function syncBackgroundColor() {
    brightness.value = scene.background.strength;
    showBrightness();
    const settings = normalizeBackgroundColor(scene.background.adjustments);
    tint.value = settings.tint;
    for (const { key, input, output, unit } of sliders) {
      input.value = settings[key];
      output.value = `${input.value}${unit}`;
    }
  }

  const layerFields = ['text', 'font', 'weight', 'scale-x', 'scale-y', 'fill', 'a', 'b', 'direction', 'outline',
    'x', 'y', 'size', 'motion', 'cycles', 'offset', 'blend', 'opacity', 'visible', 'tracking', 'slant', 'depth', 'rotation', ...Object.keys(mediaDefaults)];
  const control = (prefix, id) => byId(`${prefix}-${id}`);
  const setField = (field, value) => {
    if (value === undefined) return;
    if (field.type === 'checkbox') field.checked = value;
    else field.value = value;
  };

  function updateConditions() {
    const style = scene.background.style;
    const gradient = style === 'Gradient';
    byId('bg-colors').hidden = style === 'Image' || style === 'ShaderToy';
    byId('shader-field').hidden = style !== 'ShaderToy';
    byId('bg-b-field').hidden = style === 'Solid';
    byId('bg-direction').hidden = !gradient;
    byId('bg-direction').labels[0].hidden = !gradient;
    byId('bg-image-field').hidden = style !== 'Image';
    byId('layer-fields').hidden = !selected;
    byId('layer-text-fields').hidden = !textKinds.includes(selected?.kind);
    byId('layer-3d-fields').hidden = selected?.kind !== 'text3d';
    byId('layer-outline').parentElement.hidden = selected?.kind === 'text3d';
    byId('layer-media-fields').hidden = !mediaKinds.includes(selected?.kind);
    byId('layer-size-field').hidden = mediaKinds.includes(selected?.kind);
    byId('layer-logo-fields').hidden = selected?.kind !== 'logo';
    byId('layer-b-field').hidden = selected?.fill !== 'Gradient';
    byId('layer-direction').hidden = selected?.fill !== 'Gradient';
    byId('layer-direction').labels[0].hidden = selected?.fill !== 'Gradient';
    const index = scene.layers.indexOf(selected);
    byId('duplicate-layer').disabled = !selected || scene.layers.length >= MAX_LAYERS;
    byId('layer-up').disabled = index < 0 || index === scene.layers.length - 1;
    byId('layer-down').disabled = index <= 0;
    byId('remove-layer').disabled = index < 0;
    byId('add-layer').disabled = scene.layers.length >= MAX_LAYERS;
  }

  function renderStack() {
    stack.replaceChildren(...scene.layers.map((layer, index) => {
      const row = new Option(labelFor(layer), String(index), false, layer === selected);
      return row;
    }).reverse());
    if (!selected) stack.selectedIndex = -1;
  }

  function sync() {
    for (const id of bgFields) setField(control('bg', id), scene.background[id]);
    syncBackgroundColor();
    for (const id of layerFields) setField(control('layer', id), selected?.[id] ?? textLayer()[id]);
    syncMedia(selected);
    byId('scene-duration').value = scene.duration;
    byId('scene-aa').value = scene.antialias || 'smooth';
    renderStack();
    updateConditions();
  }

  function bind(prefix, fields, target) {
    for (const key of fields) {
      const input = control(prefix, key);
      const update = event => {
        const object = target();
        if (!object) return;
        let value = key === 'cycles' ? Number(input.value) : input.value;
        if (input.type === 'number' || input.type === 'range') {
          const numeric = input.valueAsNumber;
          if (event.type === 'input' && (!Number.isFinite(numeric) || numeric < +input.min || numeric > +input.max)) return;
          value = Number.isFinite(numeric) ? Math.min(+input.max, Math.max(+input.min, numeric)) : object[key] ?? 100;
          if (event.type === 'change') input.value = value;
        } else if (input.type === 'checkbox') value = input.checked;
        object[key] = value;
        if (key === 'text') renderStack();
        updateConditions();
        changed();
      };
      input.addEventListener('input', update);
      if (input.type === 'number') input.addEventListener('change', update);
    }
  }

  const refreshBackground = attachBackgroundGallery({
    current: () => scene, images,
    apply(background) {
      scene.background = background;
      syncShader();
      sync();
      changed();
      if (background.style === 'Image' && !background.image) byId('bg-image').click();
    }
  });
  const syncMedia = attachMediaTools({
    selected: () => selected,
    loadImages: urls => Promise.all([...new Set(urls)].map(loadImage)),
    update() { renderStack(); changed(); },
    report
  });
  bind('bg', bgFields, () => scene.background);
  bind('layer', layerFields, () => selected);

  byId('scene-duration').onchange = event => {
    const value = event.target.valueAsNumber;
    if (Number.isFinite(value)) scene.duration = Math.max(1, Math.min(30, value));
    event.target.value = scene.duration;
    changed();
  };
  byId('scene-aa').onchange = event => {
    scene.antialias = event.target.value;
    changed();
  };
  function setScene(next) {
    scene = next;
    selected = scene.layers.at(-1);
    byId('bg-image').value = byId('layer-image').value = byId('shader-texture').value = '';
    syncShader();
    report();
    sync();
    changed();
    loadSceneImages();
  }
  byId('apply-template').onclick = () => setScene(design(byId('scene-template').value));
  stack.onchange = () => {
    selected = scene.layers[Number(stack.value)];
    byId('layer-image').value = '';
    sync();
  };

  function add(layer) {
    if (scene.layers.length >= MAX_LAYERS) return;
    scene.layers.push(layer);
    selected = layer;
    byId('layer-image').value = '';
    sync();
    changed();
  }

  byId('duplicate-layer').onclick = () => {
    if (selected) add(structuredClone(selected));
  };

  byId('add-layer').onclick = () => {
    const kind = byId('layer-kind').value;
    if (textKinds.includes(kind)) {
      add(textLayer(kind === 'text3d' ? 'PIXEL' : 'TEXT', { kind, motion: kind === 'scroll' ? 'Scroll left' : 'Still' }));
      byId('layer-text').focus();
      byId('layer-text').select();
    } else if (kind === 'logo') {
      add({ kind, name: 'Image', image: '', x: 10, y: 8, size: 10, opacity: 100, motion: 'Still', visible: true });
      byId('layer-image').click();
    } else {
      add({ kind, ...mediaDefaults, name: kind === 'gif' ? 'Animated GIF' : 'Video clip', clip: [],
        x: 32, y: 8, opacity: 100, motion: 'Still', visible: true });
      byId('layer-media-file').click();
    }
  };
  byId('remove-layer').onclick = () => {
    const index = scene.layers.indexOf(selected);
    if (index < 0) return;
    scene.layers.splice(index, 1);
    selected = scene.layers[Math.min(index, scene.layers.length - 1)];
    byId('layer-image').value = '';
    sync();
    changed();
  };

  function move(delta) {
    const current = scene.layers.indexOf(selected);
    const next = current + delta;
    if (current < 0 || next < 0 || next >= scene.layers.length) return;
    [scene.layers[next], scene.layers[current]] = [selected, scene.layers[next]];
    sync();
    changed();
  }
  byId('layer-up').onclick = () => move(1);
  byId('layer-down').onclick = () => move(-1);

  function imageInput(id, target, key = 'image') {
    const input = byId(id);
    let loadVersion = 0;
    input.onchange = async () => {
      const file = input.files[0];
      const destination = target();
      if (!file || !destination) return;
      const version = ++loadVersion;
      report();
      try {
        const image = await prepareImage(file);
        if (version !== loadVersion || (destination !== scene.background && !scene.layers.includes(destination))) return;
        destination[key] = image;
        if (key === 'shaderTexture') {
          byId('shader-clear-texture').hidden = false;
          shaderFeedback('Channel 0 texture loaded.');
        }
        if (destination.kind === 'logo') destination.name = file.name.replace(/\.[^.]+$/, '');
        renderStack();
        changed();
      } catch (error) {
        if (version === loadVersion) report(error.message || 'Choose a supported image.');
      } finally {
        if (version === loadVersion) input.value = '';
      }
    };
  }
  imageInput('bg-image', () => scene.background);
  imageInput('layer-image', () => selected);
  imageInput('shader-texture', () => scene.background, 'shaderTexture');

  byId('shader-clear-texture').onclick = () => {
    scene.background.shaderTexture = '';
    byId('shader-clear-texture').hidden = true;
    shaderFeedback('Channel 0 texture cleared.');
    changed();
  };
  for (const [label, names] of Object.entries({
    Originals: ['Warp grid', 'Liquid light', 'Orbit rings'], ...shaderGroups
  })) {
    const group = document.createElement('optgroup');
    group.label = label;
    group.append(...names.map(name => new Option(name)));
    shaderPreset.append(group);
  }
  shaderPreset.append(new Option('Custom'));
  function applyShader(code, name) {
    try {
      validateShader(code);
      scene.background.shaderCode = code;
      scene.background.shaderName = name;
      if (name === 'Custom') scene.background.customCode = code;
      shaderFeedback('Shader applied.');
      changed();
    } catch (error) {
      shaderFeedback(error.message, true);
    }
  }
  shaderPreset.onchange = () => {
    if (shaderPreset.value === 'Custom') {
      shaderCode.focus();
      return;
    }
    shaderCode.value = shaders[shaderPreset.value];
    applyShader(shaderCode.value, shaderPreset.value);
  };
  shaderCode.oninput = () => {
    shaderPreset.value = 'Custom';
    shaderFeedback();
  };
  shaderFraming.onchange = () => {
    scene.background.shaderFraming = shaderFraming.value;
    changed();
  };
  shaderSpeed.oninput = () => {
    shaderSpeedValue.value = `${shaderSpeed.valueAsNumber.toFixed(1)}×`;
  };
  shaderSpeed.onchange = () => {
    scene.background.shaderSpeed = shaderSpeed.valueAsNumber;
    changed();
  };
  shaderStart.oninput = () => {
    scene.background.shaderStartFrame = shaderStart.valueAsNumber;
    showTimelinePosition();
    onShaderScrub();
  };
  shaderStart.onchange = () => {
    scene.background.shaderStartFrame = shaderStart.valueAsNumber;
    changed();
  };
  byId('shader-apply').onclick = () => applyShader(shaderCode.value, shaderPreset.value);

  sync();
  syncShader();
  async function loadSceneImages() {
    const current = scene;
    const urls = [...new Set(imageUrls(current))].filter(url => url && !images.has(url));
    if (!urls.length) return;
    const results = await Promise.allSettled(urls.map(loadImage));
    if (scene !== current) return;
    if (results.some(result => result.status === 'rejected')) report('A saved image could not be loaded.');
    refreshBackground();
    onChange();
  }
  refreshBackground();
  loadSceneImages();
  createPresetLibrary({
    current: () => ({ scene: structuredClone(scene), output: outputControls.read() }),
    load(preset) {
      outputControls.restore(preset.output);
      setScene(preset.scene);
    },
    validate: validatePreset
  });
  return { animation(speed, fps, firstFrameOnly = false) {
    try {
      const result = renderScene(scene, images, speed, fps, firstFrameOnly);
      if (!firstFrameOnly && scene.background.style === 'ShaderToy') {
        shaderStart.max = result.frames.length - 1;
        shaderStart.value = Math.min(result.frames.length - 1, scene.background.shaderStartFrame ?? 0);
        timelineDelay = result.frames[0].delay;
        showTimelinePosition();
      }
      return result;
    } catch (error) {
      if (scene.background.style === 'ShaderToy') shaderFeedback(error.message, true);
      else report(error.message || 'The composition could not render.');
      throw error;
    }
  } };
}
