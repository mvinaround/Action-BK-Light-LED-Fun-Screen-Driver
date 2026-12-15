import { classicBackgrounds, effects, renderScene } from './scene-render.js';
import { shaders } from './shader-background.js';
import { shaderGroups } from './shader-library.js';
import { WIDTH, HEIGHT } from './media.js';

const byId = id => document.getElementById(id);
const catalog = [
  ...['Solid', 'Gradient', 'Image', 'Custom shader'].map(name => ({
    name, group: 'Base styles', style: name === 'Custom shader' ? 'ShaderToy' : name
  })),
  ...Object.keys(effects).map(name => ({ name, group: 'Panel effects', style: name })),
  ...classicBackgrounds.map(name => ({ name, group: 'Classic presets', style: name })),
  ...Object.entries({ Originals: ['Warp grid', 'Liquid light', 'Orbit rings'], ...shaderGroups })
    .flatMap(([group, names]) => names.map(name => ({ name, group, style: 'ShaderToy', shader: name })))
];

function entryBackground(base, entry) {
  let background = { ...base, style: entry.style };
  const colors = effects[entry.style];
  if (colors) [background.a, background.b] = colors;
  if (entry.shader) {
    background = { ...background, shaderCode: shaders[entry.shader], shaderName: entry.shader };
  } else if (entry.name === 'Custom shader') {
    background = { ...background, shaderCode: base.customCode || (base.shaderName === 'Custom' ? base.shaderCode : ''), shaderName: 'Custom' };
  }
  return background;
}

function thumbnail(canvas, scene, background, images) {
  try {
    const { frames } = renderScene({ ...scene, background, layers: [], antialias: 'smooth' }, images, 5, 6, true);
    canvas.getContext('2d').putImageData(new ImageData(frames[0].rgba, WIDTH, HEIGHT), 0, 0);
  } catch {
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#242934';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }
}

export function attachBackgroundGallery({ current, images, apply }) {
  const dialog = byId('background-dialog');
  const group = byId('background-group');
  const search = byId('background-search');
  const grid = byId('background-grid');
  const swatch = byId('current-background');
  swatch.width = WIDTH;
  swatch.height = HEIGHT;
  group.append(...['All backgrounds', ...new Set(catalog.map(entry => entry.group))].map(name => new Option(name)));

  function currentName(background) {
    if (background.style !== 'ShaderToy') return background.style;
    return background.shaderName === 'Custom' ? 'Custom shader' : background.shaderName || 'Warp grid';
  }
  function show() {
    const scene = current();
    const query = search.value.trim().toLowerCase();
    const entries = catalog.filter(entry => (group.value === 'All backgrounds' || group.value === entry.group) &&
      entry.name.toLowerCase().includes(query));
    byId('background-empty').hidden = entries.length > 0;
    grid.replaceChildren(...entries.map(entry => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-pressed', String(entry.name === currentName(scene.background)));
      const canvas = document.createElement('canvas');
      canvas.width = WIDTH;
      canvas.height = HEIGHT;
      canvas.setAttribute('aria-hidden', 'true');
      const detail = entryBackground(scene.background, entry);
      const thumb = { ...detail, strength: 100, adjustments: undefined, shaderFraming: 'native', shaderStartFrame: 1 };
      if (entry.style === 'Gradient') [thumb.a, thumb.b] = ['#264275', '#ce5d88'];
      if (entry.style === 'Image' && !images.has(thumb.image)) [thumb.style, thumb.a, thumb.b] = ['Gradient', '#2d765f', '#33384e'];
      thumbnail(canvas, scene, thumb, images);
      const label = document.createElement('span');
      label.textContent = entry.name;
      button.append(canvas, label);
      button.onclick = () => {
        dialog.close();
        apply(detail);
      };
      return button;
    }));
  }
  group.onchange = show;
  search.oninput = show;
  byId('open-backgrounds').onclick = () => { show(); dialog.showModal(); };
  byId('close-backgrounds').onclick = () => dialog.close();
  return () => {
    const scene = current();
    byId('current-background-name').textContent = currentName(scene.background);
    thumbnail(swatch, scene, scene.background, images);
  };
}
