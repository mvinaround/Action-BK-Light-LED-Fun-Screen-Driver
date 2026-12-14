import { frameTiming, gifFrameDelays } from './timeline.js';
import { parseGIF, decompressFrame } from 'gifuct-js';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';

export const WIDTH = 64;
export const HEIGHT = 16;
const surface = document.createElement('canvas');
surface.width = WIDTH;
surface.height = HEIGHT;
const ctx = surface.getContext('2d', { alpha: false, willReadFrequently: true });

export function frame(draw) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  draw(ctx);
  return ctx.getImageData(0, 0, WIDTH, HEIGHT).data;
}

export function textAnimation(text, color, speed, fps) {
  ctx.font = 'bold 15px monospace';
  const width = Math.ceil(ctx.measureText(text).width);
  const drawAt = x => frame(context => {
    context.font = 'bold 15px monospace';
    context.fillStyle = color;
    context.textBaseline = 'middle';
    context.fillText(text, x, 8);
  });
  const travel = WIDTH + width;
  const sourceCount = Math.ceil(travel / 3);
  const sourceDelay = 150 - speed * 12;
  const timing = fps ? frameTiming(sourceCount * sourceDelay, fps) : { count: sourceCount, delay: sourceDelay };
  return {
    thumbnail: drawAt(Math.max(0, Math.round((WIDTH - width) / 2))),
    frames: Array.from({ length: timing.count }, (_, index) => ({
      rgba: drawAt(WIDTH - 2 - Math.round(travel * index / timing.count)), delay: timing.delay
    }))
  };
}

export function presetAnimation(preset, speed, fps) {
  if (preset === 'Panel test') {
    const colors = ['#ff0000', '#00ff00', '#0000ff', '#ffffff'];
    const frames = [0, 1, 2, 3].map(shift => ({
      rgba: frame(context => {
        for (let band = 0; band < 4; band++) {
          context.fillStyle = colors[(band + shift) % colors.length];
          context.fillRect(0, band * 4, WIDTH, 4);
        }
      }),
      delay: 500
    }));
    return { frames, thumbnail: frames[0].rgba };
  }
  const sourceDelay = 150 - speed * 12;
  const { count, delay } = fps ? frameTiming(36 * sourceDelay, fps) : { count: 36, delay: sourceDelay };
  const frames = Array.from({ length: count }, (_, index) => {
    const phase = index / count * Math.PI * 2;
    const rgba = frame(context => {
      for (let x = 0; x < WIDTH; x++) {
        for (let y = 0; y < HEIGHT; y++) {
          if (preset === 'Rainbow sweep') {
            const hue = (x * 5 + index / count * 360) % 360;
            context.fillStyle = `hsl(${hue} 92% ${35 + 17 * Math.cos(y / 3 + phase)}%)`;
          } else if (preset === 'Heartbeat') {
            const scale = 1 + .18 * Math.sin(phase * 2) ** 4;
            const a = (x - 31.5) / (7 * scale);
            const b = (7 - y) / (6 * scale);
            if ((a * a + b * b - 1) ** 3 - a * a * b ** 3 >= 0) continue;
            context.fillStyle = '#ff3864';
          } else {
            const wave = 7 + 4 * Math.sin(x / 8 + phase) + 1.8 * Math.cos(x / 4 - phase);
            const light = Math.max(0, 65 - 14 * Math.abs(y - wave));
            if (!light) continue;
            context.fillStyle = `hsl(${152 + (x * 2 + index / count * 110) % 110} 86% ${light}%)`;
          }
          context.fillRect(x, y, 1, 1);
        }
      }
    });
    return { rgba, delay };
  });
  return { frames, thumbnail: frames[0].rgba };
}

export function fit(source, method, sourceWidth = source.width, sourceHeight = source.height) {
  return frame(context => {
    if (method === 'stretch') {
      context.drawImage(source, 0, 0, WIDTH, HEIGHT);
      return;
    }
    const ratio = Math[method === 'cover' ? 'max' : 'min'](WIDTH / sourceWidth, HEIGHT / sourceHeight);
    const width = Math.max(1, Math.round(sourceWidth * ratio));
    const height = Math.max(1, Math.round(sourceHeight * ratio));
    context.imageSmoothingEnabled = true;
    context.drawImage(source, Math.floor((WIDTH - width) / 2), Math.floor((HEIGHT - height) / 2), width, height);
  });
}

export async function importMedia(file, method) {
  if (file.size > 20 * 1024 * 1024) throw new Error('Choose a file up to 20 MB.');
  if (!/\.gif$/i.test(file.name)) {
    const bitmap = await createImageBitmap(file);
    try { return [{ rgba: fit(bitmap, method), delay: 100 }]; }
    finally { bitmap.close(); }
  }

  const gif = parseGIF(await file.arrayBuffer());
  const source = document.createElement('canvas');
  [source.width, source.height] = [gif.lsd.width, gif.lsd.height];
  const images = gif.frames.filter(item => item.image);
  if (!images.length || images.length > 300 || source.width * source.height * images.length > 80_000_000 ||
      images.some(({ image }) => image.descriptor.width * image.descriptor.height > 8_000_000)) {
    throw new Error('Choose a smaller GIF with up to 300 frames.');
  }
  const compositor = source.getContext('2d', { willReadFrequently: true });
  const patch = document.createElement('canvas');
  const paint = patch.getContext('2d');
  return images.map(image => {
    const decoded = decompressFrame(image, gif.gct, true);
    const { left, top, width, height } = decoded.dims;
    const restore = decoded.disposalType === 3 ? compositor.getImageData(0, 0, source.width, source.height) : null;
    patch.width = width;
    patch.height = height;
    paint.putImageData(new ImageData(decoded.patch, width, height), 0, 0);
    compositor.drawImage(patch, left, top);
    const rgba = fit(source, method);
    if (restore) compositor.putImageData(restore, 0, 0);
    else if (decoded.disposalType === 2) compositor.clearRect(left, top, width, height);
    return { rgba, delay: decoded.delay || 100 };
  });
}

function uploadPalette(frames) {
  const pixelsPerFrame = WIDTH * HEIGHT;
  const stride = 4;
  const sample = new Uint8Array(frames.length * pixelsPerFrame / stride * 4);
  let offset = 0;
  for (const [index, { rgba }] of frames.entries()) {
    for (let pixel = index % stride; pixel < pixelsPerFrame; pixel += stride) {
      sample.set(rgba.subarray(pixel * 4, pixel * 4 + 4), offset);
      offset += 4;
    }
  }
  // GIF background index 0 is also the clear color on simple firmware decoders.
  return [[0, 0, 0], ...quantize(sample, 255)];
}

export async function encodeMedia(frames, { forceGif = false, forPanel = false, compatibility = false } = {}) {
  if (frames.length === 1 && !forceGif) {
    ctx.putImageData(new ImageData(frames[0].rgba, WIDTH, HEIGHT), 0, 0);
    const blob = await new Promise(resolve => surface.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Could not encode the image.');
    return { bytes: new Uint8Array(await blob.arrayBuffer()), animated: false };
  }
  const encoder = GIFEncoder();
  const sharedPalette = forPanel ? uploadPalette(frames) : undefined;
  const delays = gifFrameDelays(frames, compatibility);
  for (const [index, { rgba }] of frames.entries()) {
    const palette = sharedPalette || quantize(rgba, 64);
    encoder.writeFrame(applyPalette(rgba, palette), WIDTH, HEIGHT, {
      palette: forPanel && index > 0 ? undefined : palette,
      delay: delays[index],
      repeat: 0,
      dispose: 1
    });
  }
  encoder.finish();
  return { bytes: encoder.bytes(), animated: true, duration: delays.reduce((total, delay) => total + delay, 0) };
}
