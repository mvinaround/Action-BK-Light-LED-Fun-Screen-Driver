const profiles = {
  source: { saturation: 100, brightness: 100, gamma: 100 },
  rich: { saturation: 135, brightness: 100, gamma: 108 },
  contrast: { saturation: 118, brightness: 110, gamma: 82 }
};
const storageKey = 'pixel-sign-color-rendering-v1';
const fields = Object.keys(profiles.source);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function normalizeColorSettings(saved) {
  if (!saved) return { profile: 'source', ...profiles.source };
  const profile = Object.hasOwn(profiles, saved.profile) ? saved.profile : 'custom';
  if (profile !== 'custom') return { profile, ...profiles[profile] };
  return { profile, ...Object.fromEntries(fields.map(field => [
    field, Number.isFinite(saved[field]) ? clamp(saved[field], field === 'saturation' ? 0 : 50, 160) : 100
  ])) };
}

function readColorControls() {
  try { return normalizeColorSettings(JSON.parse(localStorage.getItem(storageKey))); }
  catch { return normalizeColorSettings(); }
}

export function createColorControls(onChange) {
  const profile = document.getElementById('color-profile');
  const controls = Object.fromEntries(fields.map(name => [name, document.getElementById(`render-${name}`)]));
  let settings = readColorControls();

  function sync() {
    profile.value = settings.profile;
    for (const [name, control] of Object.entries(controls)) {
      control.value = settings[name];
      document.getElementById(`render-${name}-value`).value =
        name === 'gamma' ? (settings[name] / 100).toFixed(2) : `${settings[name]}%`;
    }
  }

  function update() {
    sync();
    try { localStorage.setItem(storageKey, JSON.stringify(settings)); } catch {}
    onChange();
  }

  profile.onchange = () => {
    settings = { ...(profiles[profile.value] || settings), profile: profile.value };
    update();
  };
  for (const [name, control] of Object.entries(controls)) {
    control.oninput = () => {
      settings = { ...settings, profile: 'custom', [name]: control.valueAsNumber };
      update();
    };
  }
  sync();
  return {
    read: () => settings,
    restore(saved) {
      settings = normalizeColorSettings(saved);
      update();
    }
  };
}

export function renderColors(animation, { saturation, brightness, gamma }) {
  if (saturation === 100 && brightness === 100 && gamma === 100) return animation;
  const gain = brightness / 100;
  const chroma = saturation / 100;
  const tone = Float64Array.from({ length: 256 }, (_, value) => (value / 255) ** (100 / gamma));
  const result = new WeakMap();

  function recolor(source) {
    if (result.has(source)) return result.get(source);
    const rgba = new Uint8ClampedArray(source.length);
    for (let i = 0; i < source.length; i += 4) {
      const r = tone[source[i]], g = tone[source[i + 1]], b = tone[source[i + 2]];
      const luminance = .2126 * r + .7152 * g + .0722 * b;
      rgba[i] = 255 * gain * (luminance + (r - luminance) * chroma);
      rgba[i + 1] = 255 * gain * (luminance + (g - luminance) * chroma);
      rgba[i + 2] = 255 * gain * (luminance + (b - luminance) * chroma);
      rgba[i + 3] = source[i + 3];
    }
    result.set(source, rgba);
    return rgba;
  }

  return {
    ...animation,
    thumbnail: recolor(animation.thumbnail),
    frames: animation.frames.map(frame => ({ ...frame, rgba: recolor(frame.rgba) }))
  };
}
