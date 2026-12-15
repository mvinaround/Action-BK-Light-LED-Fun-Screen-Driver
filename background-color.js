export const backgroundColorControls = {
  hue: { min: -180, max: 180, initial: 0, unit: '°' },
  saturation: { min: 0, max: 200, initial: 100, unit: '%' },
  contrast: { min: 0, max: 200, initial: 100, unit: '%' },
  gamma: { min: 50, max: 200, initial: 100, unit: '%' },
  tintAmount: { min: 0, max: 100, initial: 0, unit: '%' }
};

export function normalizeBackgroundColor(source) {
  const values = {};
  for (const [key, { min, max, initial }] of Object.entries(backgroundColorControls)) {
    const value = source?.[key];
    values[key] = Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : initial;
  }
  values.tint = typeof source?.tint === 'string' && /^#[0-9a-f]{6}$/i.test(source.tint) ? source.tint : '#ffffff';
  return values;
}

export function prepareBackgroundColor(source) {
  if (!source) return null;
  const { hue, saturation, contrast, gamma, tint, tintAmount } = normalizeBackgroundColor(source);
  if (!hue && saturation === 100 && contrast === 100 && gamma === 100 && !tintAmount) return null;

  // Rotate around the neutral RGB axis and keep gray pixels neutral.
  const angle = hue * Math.PI / 180;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle) / Math.sqrt(3);
  const diagonal = (1 + 2 * cosine) / 3;
  const forward = (1 - cosine) / 3 + sine;
  const backward = (1 - cosine) / 3 - sine;
  const tintRgb = [1, 3, 5].map(offset => parseInt(tint.slice(offset, offset + 2), 16) / 255);
  const tintGain = tintRgb.map(channel => 1 - (1 - channel) * tintAmount / 100);
  const saturationGain = saturation / 100;
  const contrastGain = contrast / 100;
  const curve = Array.from({ length: 256 }, (_, value) => 255 * (value / 255) ** (100 / gamma));

  function adjust(channel, luma, gain) {
    const saturated = luma + (channel - luma) * saturationGain;
    const contrasted = Math.round(127.5 + (saturated - 127.5) * contrastGain);
    return curve[Math.max(0, Math.min(255, contrasted))] * gain;
  }

  return ctx => {
    const pixels = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
    const data = pixels.data;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const red = diagonal * r + backward * g + forward * b;
      const green = forward * r + diagonal * g + backward * b;
      const blue = backward * r + forward * g + diagonal * b;
      const luma = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      data[i] = adjust(red, luma, tintGain[0]);
      data[i + 1] = adjust(green, luma, tintGain[1]);
      data[i + 2] = adjust(blue, luma, tintGain[2]);
    }
    ctx.putImageData(pixels, 0, 0);
  };
}
