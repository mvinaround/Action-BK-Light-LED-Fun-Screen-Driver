// The panel may return to stored playback during silence. Repeat even identical frames.
export async function streamFrames({active, cadence, write, gap, wait = ms => new Promise(resolve => setTimeout(resolve, ms))}) {
  let previous;
  while (active()) {
    const start = performance.now();
    if (previous !== undefined && start - previous > Math.max(1000, cadence * 3)) {
      gap(Math.round(start - previous));
    }
    previous = start;
    await write(start);
    if (active()) await wait(Math.max(0, cadence - (performance.now() - start)));
  }
}
