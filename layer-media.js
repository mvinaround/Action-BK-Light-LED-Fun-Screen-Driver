import { decodeGif } from './media.js';
import { makeVideoLoop, withVideo } from './video.js';

export const mediaKinds = ['gif', 'video'];
export const mediaDefaults = {
  'box-width': 64, 'box-height': 16, fit: 'contain', loop: 'forward', zoom: 100,
  'crop-x': 50, 'crop-y': 50, 'media-speed': 100
};

const sampleCanvas = document.createElement('canvas');
const sampleContext = sampleCanvas.getContext('2d');
const capture = (source, width, height) => {
  const scale = Math.min(1, 64 / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  if (sampleCanvas.width !== w || sampleCanvas.height !== h) {
    sampleCanvas.width = w;
    sampleCanvas.height = h;
  }
  sampleContext.clearRect(0, 0, w, h);
  sampleContext.drawImage(source, 0, 0, w, h);
  return sampleCanvas.toDataURL('image/png');
};

export function clipSequence(clip, direction) {
  if (direction === 'reverse') return [...clip].reverse();
  if (direction === 'pingpong') return clip.concat(clip.slice(1, -1).reverse());
  return clip;
}

export function clipFrame(sequence, elapsed, duration) {
  let remaining = (elapsed % duration + duration) % duration;
  for (const frame of sequence) {
    if (remaining < frame.delay) return frame.image;
    remaining -= frame.delay;
  }
  return sequence.at(-1)?.image;
}

export function drawMediaLayer(ctx, image, layer, x, y) {
  const w = layer['box-width'], h = layer['box-height'];
  const scaleX = w / image.width, scaleY = h / image.height;
  const zoom = layer.zoom / 100;
  const ratio = layer.fit === 'cover' ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
  const dw = image.width * (layer.fit === 'stretch' ? scaleX : ratio) * zoom;
  const dh = image.height * (layer.fit === 'stretch' ? scaleY : ratio) * zoom;
  const left = x - w / 2, top = y - h / 2;
  const dx = dw > w ? left - (dw - w) * layer['crop-x'] / 100 : x - dw / 2;
  const dy = dh > h ? top - (dh - h) * layer['crop-y'] / 100 : y - dh / 2;
  ctx.beginPath();
  ctx.rect(left, top, w, h);
  ctx.clip();
  ctx.drawImage(image, dx, dy, dw, dh);
}

export function attachMediaTools({ selected, loadImages, update, report }) {
  const byId = id => document.getElementById(id);
  const source = byId('layer-media-file');
  const trim = byId('video-trim-fields');
  const start = byId('clip-start');
  const end = byId('clip-end');
  const build = byId('clip-build');
  const sampleRate = byId('clip-fps');
  const info = byId('layer-media-info');
  const inputs = new WeakMap();
  let active;
  let task;
  const show = value => {
    info.hidden = !value;
    info.textContent = value;
  };

  function bindLayer(layer) {
    if (active !== layer) {
      task?.abort();
      active = layer;
      source.value = '';
    }
    const input = layer && inputs.get(layer);
    trim.hidden = !input?.duration;
    if (input?.duration) {
      start.max = end.max = input.duration;
      start.value = input.start;
      end.value = input.end;
      sampleRate.value = input.fps;
    }
    source.accept = layer?.kind === 'gif' ? '.gif,image/gif' : '.mp4,.mov,.webm,.m4v,.mkv,video/*';
    const count = layer?.clip?.length;
    show(count ? `${layer.name} · ${count} frames` : '');
    if (input?.duration && !count) show(`Video ready. Set the trim, then build the loop.`);
  }

  async function buildClip(layer, read) {
    task?.abort();
    const controller = task = new AbortController();
    show('Reading media…');
    try {
      const result = await read(controller.signal);
      controller.signal.throwIfAborted();
      if (result) {
        await loadImages(result.map(frame => frame.image));
        controller.signal.throwIfAborted();
        layer.clip = result;
        layer.name = inputs.get(layer).file.name;
        update();
      }
      bindLayer(layer);
    } catch (error) {
      if (!controller.signal.aborted) {
        report(error.message || 'Media could not be decoded.');
        show(layer.clip?.length ? 'Showing the previously built clip.' : '');
      }
    }
  }

  source.onchange = () => {
    const file = source.files[0];
    const layer = selected();
    source.value = '';
    if (!file || !layer) return;
    if (layer.kind === 'gif') {
      inputs.set(layer, { file });
      buildClip(layer, () => decodeGif(file, capture));
    } else {
      buildClip(layer, signal => withVideo(file, signal, video => {
        inputs.set(layer, { file, duration: video.duration, start: 0, end: Math.min(video.duration, 4), fps: '12' });
      }));
    }
  };
  const editTrim = () => {
    const input = inputs.get(selected());
    if (!input) return;
    input.start = start.valueAsNumber;
    input.end = end.valueAsNumber;
    input.fps = sampleRate.value;
    show('Trim changed. Build the video loop to apply it.');
  };
  start.oninput = end.oninput = sampleRate.onchange = editTrim;
  build.onclick = () => {
    const layer = selected();
    const input = inputs.get(layer);
    if (!input?.duration) return;
    editTrim();
    const fps = Number(input.fps);
    buildClip(layer, signal => withVideo(input.file, signal, video => makeVideoLoop(video, {
      start: input.start, end: input.end, fps
    }, signal, (done, total) => show(`Decoding frame ${done} / ${total}…`), capture)));
  };
  return bindLayer;
}
