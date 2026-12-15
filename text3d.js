export function textGeometry(layer) {
  const { text, depth = 4, font, weight, tracking = 0, slant = 'normal' } = layer;
  const mask = document.createElement('canvas');
  mask.width = 1024;
  mask.height = 12;
  const context = mask.getContext('2d');
  context.font = `${slant} ${weight} 12px ${font}`;
  context.letterSpacing = `${tracking}px`;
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

function angles(motion, phase) {
  switch (motion) {
    case 'Spin': return [phase, .12, 0];
    case 'Tilt': return [.48 * Math.sin(phase), .85 * Math.sin(phase), 0];
    case 'Tumble': return [phase, phase, 0];
    case 'Rock': return [.7 * Math.sin(phase), .12, .17 * Math.cos(phase)];
    case 'Flip': return [0, phase, 0];
    case 'Corkscrew': return [phase, .2, phase];
    default: return [.15, .12, 0];
  }
}

function shaded(hex, shade) {
  const values = hex.slice(1).match(/../g).map(channel => Math.round(parseInt(channel, 16) * shade));
  return `rgb(${values.join(', ')})`;
}

export function drawText3D(ctx, geometry, layer, phase) {
  const { faces, width } = geometry;
  const scale = Math.min(layer.size / 12, 58 / (width + layer.depth));
  const [yaw, pitch, roll] = angles(layer.rotation, phase);
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const projected = faces.map(({ vertices, shade }) => {
    let order = 0;
    const points = vertices.map(([x, y, z]) => {
      const px = x * cy + z * sy;
      const yawZ = z * cy - x * sy;
      const py = y * cp - yawZ * sp;
      const pz = y * sp + yawZ * cp;
      order += pz;
      const perspective = scale * 150 / (150 - pz * scale);
      return [(px * cr - py * sr) * perspective, (px * sr + py * cr) * perspective];
    });
    return { points, shade, order };
  }).sort((a, b) => a.order - b.order);

  const paints = new Map();
  function paint(shade) {
    if (paints.has(shade)) return paints.get(shade);
    const start = shaded(layer.a, shade);
    if (layer.fill !== 'Gradient') {
      paints.set(shade, start);
      return start;
    }
    const halfWidth = Math.max(.5, width * scale / 2);
    const halfHeight = Math.max(.5, layer.size / 2);
    const direction = layer.direction;
    const gradient = ctx.createLinearGradient(
      direction === 'vertical' ? 0 : -halfWidth, direction === 'horizontal' ? 0 : -halfHeight,
      direction === 'vertical' ? 0 : halfWidth, direction === 'horizontal' ? 0 : halfHeight
    );
    gradient.addColorStop(0, start);
    gradient.addColorStop(1, shaded(layer.b, shade));
    paints.set(shade, gradient);
    return gradient;
  }

  for (const { points, shade } of projected) {
    ctx.fillStyle = paint(shade);
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = .4;
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}
