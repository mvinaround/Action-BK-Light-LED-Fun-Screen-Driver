import { frameTiming } from './timeline.js';
import { frame, WIDTH, HEIGHT } from './media.js';

function geometry(text, depth) {
  const mask = document.createElement('canvas');
  mask.width = 256;
  mask.height = 12;
  const context = mask.getContext('2d');
  context.font = 'bold 12px monospace';
  context.textBaseline = 'middle';
  const width = Math.min(mask.width, Math.ceil(context.measureText(text).width) + 2);
  context.fillText(text, 1, 6);
  const pixels = context.getImageData(0, 0, width, mask.height).data;
  const filled = (x, y) => x >= 0 && x < width && y >= 0 && y < mask.height && pixels[(y * width + x) * 4 + 3] > 115;
  const faces = [];

  for (let y = 0; y < mask.height; y++) {
    for (let x = 0; x < width; x++) {
      if (!filled(x, y)) continue;
      const left = x - width / 2;
      const top = y - mask.height / 2;
      const front = [[left, top], [left + 1, top], [left + 1, top + 1], [left, top + 1]]
        .map(([px, py]) => [px, py, depth / 2]);
      const back = front.map(([px, py, pz]) => [px, py, -pz]);
      faces.push({ vertices: front, shade: 1 }, { vertices: back, shade: .8 });
      const neighbors = [[x, y - 1], [x + 1, y], [x, y + 1], [x - 1, y]];
      for (const [edge, neighbor] of neighbors.entries()) {
        if (filled(...neighbor)) continue;
        const next = (edge + 1) % 4;
        faces.push({ vertices: [front[edge], front[next], back[next], back[edge]], shade: edge % 2 ? .52 : .68 });
      }
    }
  }
  return { faces, width };
}

export function text3dAnimation(text, color, depth, motion, speed, fps) {
  const { faces, width } = geometry(text, depth);
  const scale = Math.min(1.05, 57 / (width + depth), 14 / (12 + depth * .5));
  const rgb = color.slice(1).match(/../g).map(channel => Number.parseInt(channel, 16));
  const duration = 5600 - speed * 450;
  const { count, delay } = frameTiming(duration, fps);

  function render(phase) {
    const yaw = motion === 'tilt' ? .48 * Math.sin(phase) : phase;
    const pitch = motion === 'tilt' ? .85 * Math.sin(phase) : motion === 'tumble' ? phase : .12;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);

    return frame(context => {
      const projected = faces.map(({ vertices, shade }) => {
        let totalDepth = 0;
        const points = vertices.map(([x, y, z]) => {
          const rotatedX = x * cy + z * sy;
          const yawZ = z * cy - x * sy;
          const rotatedY = y * cp - yawZ * sp;
          const rotatedZ = y * sp + yawZ * cp;
          totalDepth += rotatedZ;
          const perspective = scale * 150 / (150 - rotatedZ * scale);
          return [WIDTH / 2 + rotatedX * perspective, HEIGHT / 2 + rotatedY * perspective];
        });
        return { points, shade, totalDepth };
      });
      projected.sort((a, b) => a.totalDepth - b.totalDepth);
      const colors = new Map();
      for (const { points, shade } of projected) {
        if (!colors.has(shade)) colors.set(shade, `rgb(${rgb.map(channel => Math.round(channel * shade)).join(',')})`);
        context.fillStyle = colors.get(shade);
        context.strokeStyle = context.fillStyle;
        context.lineWidth = .4;
        context.beginPath();
        context.moveTo(...points[0]);
        for (const point of points.slice(1)) context.lineTo(...point);
        context.closePath();
        context.fill();
        context.stroke();
      }
    });
  }

  return {
    frames: Array.from({ length: count }, (_, index) => ({
      rgba: render(index / count * Math.PI * 2), delay
    }))
  };
}
