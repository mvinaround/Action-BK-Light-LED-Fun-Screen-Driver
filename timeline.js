export const durationOf = frames => frames.reduce((duration, frame) => duration + frame.delay, 0);

export function sampleFrames(frames, fps) {
  const duration = durationOf(frames);
  const count = Math.max(1, Math.round(duration * fps / 1000));
  let index = 0;
  let nextTime = frames[0].delay;
  return Array.from({ length: count }, (_, step) => {
    const time = step * duration / count;
    while (time >= nextTime && index < frames.length - 1) nextTime += frames[++index].delay;
    return { rgba: frames[index].rgba, delay: duration / count };
  });
}
