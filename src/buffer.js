// Pixel buffer: a plain RGBA raster. Must also run in a browser,
// so no Node imports here.

export function createBuffer(width, height) {
  return {
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4),
  };
}

export function clear(buf, r, g, b, a = 255) {
  const d = buf.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
    d[i + 3] = a;
  }
}

function inside(buf, x, y) {
  return x >= 0 && y >= 0 && x < buf.width && y < buf.height;
}

export function setPixel(buf, x, y, r, g, b, a = 255) {
  x = Math.floor(x);
  y = Math.floor(y);
  if (!inside(buf, x, y)) return;
  const i = (y * buf.width + x) * 4;
  const d = buf.data;
  d[i] = r;
  d[i + 1] = g;
  d[i + 2] = b;
  d[i + 3] = a;
}

export function getPixel(buf, x, y) {
  x = Math.floor(x);
  y = Math.floor(y);
  if (!inside(buf, x, y)) return null;
  const i = (y * buf.width + x) * 4;
  const d = buf.data;
  return [d[i], d[i + 1], d[i + 2], d[i + 3]];
}

export function blendPixel(buf, x, y, r, g, b, alpha) {
  x = Math.floor(x);
  y = Math.floor(y);
  if (!inside(buf, x, y)) return;
  const a = Math.min(1, Math.max(0, alpha));
  const i = (y * buf.width + x) * 4;
  const d = buf.data;
  d[i] = r * a + d[i] * (1 - a);
  d[i + 1] = g * a + d[i + 1] * (1 - a);
  d[i + 2] = b * a + d[i + 2] * (1 - a);
  d[i + 3] = 255; // source-over keeps the buffer fully opaque
}

export function addPixel(buf, x, y, r, g, b) {
  x = Math.floor(x);
  y = Math.floor(y);
  if (!inside(buf, x, y)) return;
  const i = (y * buf.width + x) * 4;
  const d = buf.data;
  // Uint8ClampedArray saturates at 255 automatically.
  d[i] += r;
  d[i + 1] += g;
  d[i + 2] += b;
}