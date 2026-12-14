import { shaders, prepareShader } from './shader-background.js';
import { frameTiming } from './timeline.js';
import { frame, WIDTH, HEIGHT } from './media.js';

export const effects = {
  'Sunset drive': ['#ff7848', '#b62cff'],
  'Starfield': ['#4cbcff', '#1d1957'],
  'Equalizer': ['#27e5bb', '#263aaf'],
  'Pixel rain': ['#34fa84', '#04311e'],
  'Neon plasma': ['#45e9ff', '#e038a9']
};

const TAU = Math.PI * 2;
const SAMPLE_SCALE = 3;

function makeSurface(scale, options) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * scale;
  canvas.height = HEIGHT * scale;
  return canvas.getContext('2d', options);
}
const mask = makeSurface(1, { willReadFrequently: true });
const oversampled = makeSurface(SAMPLE_SCALE, { alpha: false });
oversampled.scale(SAMPLE_SCALE, SAMPLE_SCALE);
const wrap = (value, period) => ((value % period) + period) % period;

function gradient(ctx, colors, direction, x, y, width, height) {
  const end = direction === 'vertical' ? [x, y + height] :
    direction === 'diagonal' ? [x + width, y + height] : [x + width, y];
  const fill = ctx.createLinearGradient(x, y, ...end);
  colors.forEach((color, index) => fill.addColorStop(index, color));
  return fill;
}

function effect(ctx, style, a, b, t) {
  if (style === 'Sunset drive') {
    ctx.fillStyle = gradient(ctx, [b, '#100b2e'], 'vertical', 0, 0, WIDTH, HEIGHT);
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = a;
    ctx.beginPath();
    ctx.arc(32, 7, 7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = b;
    for (let y = 6; y < 14; y += 3) ctx.fillRect(25, y, 14, 1);
    ctx.fillStyle = '#100b2e';
    ctx.fillRect(0, 10, WIDTH, 6);
    ctx.strokeStyle = a;
    ctx.lineWidth = .55;
    ctx.beginPath();
    for (let x = -32; x <= 96; x += 16) {
      ctx.moveTo(32 + (x - 32) / 8, 10);
      ctx.lineTo(x, 16);
    }
    for (let i = 0; i < 4; i++) {
      const y = 10 + 6 * (wrap(i + t, 4) / 4) ** 2;
      ctx.moveTo(0, y);
      ctx.lineTo(64, y);
    }
    ctx.stroke();
  } else if (style === 'Starfield' || style === 'Pixel rain') {
    ctx.fillStyle = b;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = a;
    const rain = style === 'Pixel rain';
    for (let i = 0; i < (rain ? 21 : 37); i++) {
      const x = rain ? i * 3 : wrap(i * 19 + t * (1 + i % 3) * WIDTH, WIDTH);
      const y = rain ? wrap(i * 7 + t * (1 + i % 3) * HEIGHT, HEIGHT) : (i * 13 + Math.floor(i / 4)) % HEIGHT;
      ctx.globalAlpha = rain ? .7 : .2 + (i % 5) * .17;
      ctx.fillRect(Math.floor(x), Math.floor(y), 1, rain ? 3 : 1);
    }
    ctx.globalAlpha = 1;
  } else if (style === 'Equalizer') {
    ctx.fillStyle = b;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = a;
    for (let i = 0; i < 16; i++) {
      const bars = 1 + Math.round(6 * Math.abs(Math.sin(t * TAU + i * .58) * Math.cos(t * TAU - i)));
      for (let y = 0; y < bars; y++) ctx.fillRect(i * 4 + 1, 15 - y * 2, 2, 1);
    }
  } else if (style === 'Neon plasma') {
    ctx.fillStyle = gradient(ctx, [a, b], 'horizontal', 0, 0, WIDTH, HEIGHT);
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    for (let x = 0; x < WIDTH; x++) {
      const y = 8 + 4 * Math.sin(x / 8 + t * TAU);
      ctx.fillStyle = '#090523';
      ctx.fillRect(x, 0, 1, Math.max(0, y - 2));
      ctx.fillRect(x, y + 2, 1, HEIGHT);
    }
  }
}

export function effectAnimation(name, speed, fps) {
  const colors = effects[name];
  const sourceDelay = 150 - speed * 12;
  const { count, delay } = fps ? frameTiming(32 * sourceDelay, fps) : { count: 32, delay: sourceDelay };
  return { frames: Array.from({ length: count }, (_, index) => ({
    rgba: frame(ctx => effect(ctx, name, ...colors, index / count)),
    delay
  })) };
}

function drawBackground(ctx, background, images, t, shaderFrame, framing) {
  const { style, a, b, direction, image, strength } = background;
  ctx.save();
  ctx.globalAlpha = strength / 100;
  if (shaderFrame) {
    if (framing === 'crop') {
      const height = shaderFrame.width * HEIGHT / WIDTH;
      const top = (shaderFrame.height - height) / 2;
      ctx.drawImage(shaderFrame, 0, top, shaderFrame.width, height, 0, 0, WIDTH, HEIGHT);
    } else {
      ctx.drawImage(shaderFrame, 0, 0, WIDTH, HEIGHT);
    }
  } else if (images.has(image) && style === 'Image') {
    const source = images.get(image);
    const scale = Math.max(WIDTH / source.width, HEIGHT / source.height);
    const width = source.width * scale, height = source.height * scale;
    ctx.drawImage(source, (WIDTH - width) / 2, (HEIGHT - height) / 2, width, height);
  } else if (Object.hasOwn(effects, style)) {
    ctx.globalAlpha = 1;
    effect(ctx, style, a, b, t);
    // Dim the complete effect uniformly, including its partially transparent details.
    if (strength < 100) {
      ctx.globalAlpha = (100 - strength) / 100;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
  } else {
    ctx.fillStyle = style === 'Gradient' ? gradient(ctx, [a, b], direction, 0, 0, WIDTH, HEIGHT) : a;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }
  ctx.restore();
}

function drawLayer(ctx, layer, images, time, crisp) {
  if (!layer.visible) return;
  const phase = time * TAU;
  const x = layer.x + (layer.motion === 'Drift' ? Math.round(5 * Math.sin(phase)) : 0);
  const y = layer.y + (layer.motion === 'Bounce' ? Math.round(Math.sin(phase) * 2) : 0);
  const opacity = layer.opacity / 100 * (layer.motion === 'Pulse' ? .55 + .45 * Math.cos(phase) : 1);
  ctx.save();
  ctx.globalAlpha = opacity;
  if (layer.kind === 'logo') {
    const source = images.get(layer.image);
    if (source) {
      const width = Math.min(64, Math.max(1, Math.round(layer.size * source.width / source.height)));
      ctx.drawImage(source, Math.round(x - width / 2), Math.round(y - layer.size / 2), width, layer.size);
    }
  } else {
    const target = crisp ? mask : ctx;
    if (crisp) mask.clearRect(0, 0, WIDTH, HEIGHT);
    target.save();
    target.translate(x, y);
    target.scale((layer['scale-x'] ?? 100) / 100, (layer['scale-y'] ?? 100) / 100);
    target.font = `${layer.weight} ${layer.size}px ${layer.font}`;
    target.textAlign = 'center';
    target.textBaseline = 'middle';
    const width = Math.max(1, Math.min(64, target.measureText(layer.text).width));
    target.fillStyle = layer.fill === 'Gradient'
      ? gradient(target, [layer.a, layer.b], layer.direction, -width / 2, -layer.size / 2, width, layer.size)
      : layer.a;
    if (layer.outline) {
      target.lineWidth = 2;
      target.lineJoin = 'round';
      target.strokeStyle = '#000';
      target.strokeText(layer.text, 0, 0, 64);
    }
    target.fillText(layer.text, 0, 0, 64);
    target.restore();
    if (crisp) {
      const edges = mask.getImageData(0, 0, WIDTH, HEIGHT);
      for (let index = 3; index < edges.data.length; index += 4) {
        edges.data[index] = edges.data[index] >= 128 ? 255 : 0;
      }
      mask.putImageData(edges, 0, 0);
      ctx.drawImage(mask.canvas, 0, 0);
    }
  }
  ctx.restore();
}

export function renderScene(scene, images, speed, fps, firstFrameOnly = false) {
  const shaderBackground = scene.background.style === 'ShaderToy';
  const continuous = shaderBackground || Object.hasOwn(effects, scene.background.style) ||
    scene.layers.some(layer => layer.visible && layer.motion !== 'Still');
  const duration = scene.duration * 1000 * (5 / speed);
  const { count, delay } = continuous ? frameTiming(duration, fps) : { count: 1, delay: duration };
  const scale = scene.antialias === 'supersampled' ? SAMPLE_SCALE : 1;
  const shaderFraming = scene.background.shaderFraming ?? 'auto';
  const framing = shaderFraming === 'auto' ? (scene.background.shaderName === 'Custom' ? 'crop' : 'native') : shaderFraming;
  const shaderHeight = framing === 'native' ? HEIGHT : WIDTH * 9 / 16;
  const shader = shaderBackground
    ? prepareShader(scene.background.shaderCode || shaders['Warp grid'], {
      width: WIDTH * scale, height: shaderHeight * scale, count, delay,
      texture: images.get(scene.background.shaderTexture), speed: scene.background.shaderSpeed ?? 1,
      startFrame: Math.max(0, Math.min(count - 1, scene.background.shaderStartFrame ?? 0))
    })
    : undefined;
  return { frames: Array.from({ length: firstFrameOnly ? 1 : count }, (_, index) => {
    const t = index / count;
    return {
      rgba: frame(ctx => {
        const crisp = scene.antialias === 'crisp';
        const useSupersampling = scene.antialias === 'supersampled';
        const target = useSupersampling ? oversampled : ctx;
        target.save();
        if (useSupersampling) {
          target.fillStyle = '#000';
          target.fillRect(0, 0, WIDTH, HEIGHT);
        }
        target.imageSmoothingEnabled = !crisp;
        drawBackground(target, scene.background, images, t, shader?.(index), framing);
        scene.layers.forEach(layer => drawLayer(target, layer, images, t, crisp));
        target.restore();
        if (useSupersampling) {
          ctx.save();
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(oversampled.canvas, 0, 0, WIDTH, HEIGHT);
          ctx.restore();
        }
      }),
      delay
    };
  }) };
}
