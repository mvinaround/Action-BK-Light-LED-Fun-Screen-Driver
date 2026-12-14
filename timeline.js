export const durationOf = frames => frames.reduce((duration, frame) => duration + frame.delay, 0);

export function frameTiming(duration, fps) {
  const delay = 1000 / fps;
  return { count: Math.max(2, Math.round(duration / delay)), delay };
}

export function gifFrameDelays(frames, compatibility = false) {
  const minimum = compatibility ? 100 : 20;
  let elapsed = 0;
  let encoded = 0;
  return frames.map(frame => {
    elapsed += Math.max(minimum, frame.delay);
    const boundary = Math.round(elapsed / 10) * 10;
    const delay = boundary - encoded;
    encoded = boundary;
    return delay;
  });
}

export function sampleFrames(frames, fps) {
  const duration = durationOf(frames);
  const { count, delay } = frameTiming(duration, fps);
  let index = 0;
  let nextTime = frames[0].delay;
  return Array.from({ length: count }, (_, step) => {
    const time = step * duration / count;
    while (time >= nextTime && index < frames.length - 1) nextTime += frames[++index].delay;
    return { rgba: frames[index].rgba, delay };
  });
}
