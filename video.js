import { fit } from './media.js';

export const VIDEO_FRAME_LIMIT = 300;

function waitForVideo(video, event, signal, start) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => finish(new Error('Video decoding timed out. Try another local clip.')), 8000);
    const success = () => finish();
    const failure = () => finish(new Error('This video could not be decoded. Try WebM or an MP4 supported by your system.'));
    const abort = () => finish(signal.reason);
    function finish(error) {
      clearTimeout(timer);
      video.removeEventListener(event, success);
      video.removeEventListener('error', failure);
      signal.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve();
    }
    video.addEventListener(event, success, { once: true });
    video.addEventListener('error', failure, { once: true });
    signal.addEventListener('abort', abort, { once: true });
    try { start(); } catch (error) { finish(error); }
  });
}

export async function withVideo(file, signal, read) {
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  const url = URL.createObjectURL(file);
  try {
    await waitForVideo(video, 'loadeddata', signal, () => { video.src = url; });
    if (!video.videoWidth || !Number.isFinite(video.duration) || video.duration <= 0) {
      throw new Error('Choose a video with a known duration.');
    }
    return await read(video);
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

export function videoLoopOptions(start, end, fps, direction) {
  const count = Math.max(1, Math.round((end - start) * fps));
  return { count, loopCount: direction === 'pingpong' && count > 1 ? 2 * count - 2 : count };
}

export async function makeVideoLoop(video, options, signal, progress) {
  const { start, end, fps, resize, direction } = options;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > video.duration) {
    throw new Error('Enter a start and end within the clip. End must be after start.');
  }
  const { count, loopCount } = videoLoopOptions(start, end, fps, direction);
  if (loopCount > VIDEO_FRAME_LIMIT) throw new Error('Shorten the trim or lower the frame rate to fit 300 output frames.');
  const delay = 1000 * (end - start) / count;
  const frames = [];
  for (let index = 0; index < count; index++) {
    signal.throwIfAborted();
    const time = start + (end - start) * index / count;
    if (Math.abs(video.currentTime - time) > .0001) {
      await waitForVideo(video, 'seeked', signal, () => { video.currentTime = time; });
    }
    frames.push({ rgba: fit(video, resize, video.videoWidth, video.videoHeight), delay });
    if (index % 8 === 0 || index === count - 1) progress(index + 1, count);
  }
  if (direction === 'reverse') return frames.reverse();
  if (direction === 'pingpong') return frames.concat(frames.slice(1, -1).reverse());
  return frames;
}
