import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuffer, clear, getPixel } from '../src/buffer.js';
import { fillPolygon } from '../src/raster.js';
import { clearLayer, compositeLayer, bloom, vignette } from '../src/post.js';

// A rectangle polygon covering exactly the pixels x0..x1-1, y0..y1-1
// (pixel centres px + 0.5 in [x0, x1)).
const rect = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

// Deterministic pseudo-random byte stream (a simple hash, no Math.random).
function hashByte(i) {
  let n = Math.imul(i + 1, 374761393);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return n >>> 0;
}

// --- compositeLayer ---

test('compositeLayer with an empty layer changes nothing', () => {
  const dst = createBuffer(4, 3);
  clear(dst, 40, 50, 60);
  const before = [...dst.data];
  const layer = createBuffer(8, 6);
  clearLayer(layer); // every byte 0: alpha 0 everywhere
  compositeLayer(dst, layer);
  assert.deepEqual([...dst.data], before);
});

test('compositeLayer: a fully covered block gives exactly the layer colour', () => {
  const dst = createBuffer(2, 2);
  clear(dst, 0, 0, 0);
  const layer = createBuffer(4, 4);
  clearLayer(layer);
  for (let i = 0; i < layer.data.length; i += 4) {
    layer.data[i] = 100;
    layer.data[i + 1] = 150;
    layer.data[i + 2] = 200;
    layer.data[i + 3] = 255;
  }
  compositeLayer(dst, layer);
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 2; x++) {
      assert.deepEqual(getPixel(dst, x, y), [100, 150, 200, 255]);
    }
  }
});

test('compositeLayer: 2 of 4 covered pixels give the half-way mix', () => {
  const dst = createBuffer(1, 1);
  clear(dst, 30, 40, 50);
  const layer = createBuffer(2, 2);
  clearLayer(layer);
  // Two covered pixels of colour (110, 210, 90); two untouched.
  layer.data[0] = 110;
  layer.data[1] = 210;
  layer.data[2] = 90;
  layer.data[3] = 255;
  layer.data[4] = 110;
  layer.data[5] = 210;
  layer.data[6] = 90;
  layer.data[7] = 255;
  compositeLayer(dst, layer);
  // 30 + (110 - 30) * 2/4 = 70, 40 + (210 - 40) * 2/4 = 125, 50 + (90 - 50) * 2/4 = 70
  assert.deepEqual(getPixel(dst, 0, 0), [70, 125, 70, 255]);
});

test('compositeLayer: size mismatch throws', () => {
  const dst = createBuffer(4, 3);
  clear(dst, 1, 2, 3);
  assert.throws(() => compositeLayer(dst, createBuffer(9, 6)), Error); // wrong width
  assert.throws(() => compositeLayer(dst, createBuffer(8, 5)), Error); // wrong height
  assert.throws(() => compositeLayer(dst, createBuffer(12, 9)), Error); // 3x of 4x3 is 12x9 but factor is 2
});

test('compositeLayer: dst alpha stays 255', () => {
  const dst = createBuffer(2, 2);
  clear(dst, 10, 20, 30, 255);
  const layer = createBuffer(4, 4);
  clearLayer(layer);
  // Cover only one pixel of the dst (0, 0) block.
  layer.data[0] = 200;
  layer.data[1] = 200;
  layer.data[2] = 200;
  layer.data[3] = 255;
  compositeLayer(dst, layer);
  assert.equal(getPixel(dst, 0, 0)[3], 255);
  assert.equal(getPixel(dst, 1, 1)[3], 255);
});

// --- bloom ---

test('bloom: a black image stays black', () => {
  const buf = createBuffer(64, 64);
  bloom(buf, {});
  for (let i = 0; i < buf.data.length; i++) {
    assert.equal(buf.data[i], 0);
  }
});

test('bloom: an 8x8 white square on black', () => {
  const buf = createBuffer(512, 512);
  clear(buf, 0, 0, 0);
  fillPolygon(buf, rect(252, 252, 260, 260), [255, 255, 255]);
  // sanity: the square is exactly 8x8
  assert.deepEqual(getPixel(buf, 252, 252), [255, 255, 255, 255]);
  assert.deepEqual(getPixel(buf, 259, 259), [255, 255, 255, 255]);
  assert.equal(getPixel(buf, 251, 255)[0], 0);
  assert.equal(getPixel(buf, 260, 255)[0], 0);

  bloom(buf, {}); // threshold 200, radius 24, amount 0.6

  // The centre keeps its 255.
  for (const [x, y] of [[252, 252], [259, 252], [252, 259], [259, 259]]) {
    assert.deepEqual(getPixel(buf, x, y), [255, 255, 255, 255]);
  }

  // Pixels 10 pixels outside the square light up (above 0).
  const near = [
    getPixel(buf, 242, 255), // 10 px left
    getPixel(buf, 269, 255), // 10 px right
    getPixel(buf, 255, 242), // 10 px up
    getPixel(buf, 255, 269), // 10 px down
  ];
  for (const p of near) {
    for (let c = 0; c < 3; c++) assert.ok(p[c] > 0, 'expected a glow here');
  }

  // Pixels 200 pixels away stay at exactly 0.
  const far = [
    getPixel(buf, 52, 255), // 252 - 200
    getPixel(buf, 459, 255), // 259 + 200
    getPixel(buf, 255, 52),
    getPixel(buf, 255, 459),
  ];
  for (const p of far) {
    for (let c = 0; c < 3; c++) assert.equal(p[c], 0);
  }

  // The glow is symmetric left/right and up/down (within 1).
  const left = getPixel(buf, 242, 255);
  const right = getPixel(buf, 269, 255);
  for (let c = 0; c < 3; c++) {
    assert.ok(Math.abs(left[c] - right[c]) <= 1, 'left/right symmetry');
  }
  const up = getPixel(buf, 255, 242);
  const down = getPixel(buf, 255, 269);
  for (let c = 0; c < 3; c++) {
    assert.ok(Math.abs(up[c] - down[c]) <= 1, 'up/down symmetry');
  }
});

test('bloom: an image with nothing above the threshold is unchanged', () => {
  const buf = createBuffer(64, 64);
  clear(buf, 150, 100, 200);
  const before = [...buf.data];
  bloom(buf, {});
  assert.deepEqual([...buf.data], before);
});

test('bloom: amount 0 changes nothing', () => {
  const buf = createBuffer(64, 64);
  clear(buf, 0, 0, 0);
  fillPolygon(buf, rect(20, 20, 28, 28), [255, 255, 255]);
  const before = [...buf.data];
  bloom(buf, { amount: 0 });
  assert.deepEqual([...buf.data], before);
});

test('bloom: no pixel gets darker on a pseudo-random image', () => {
  const buf = createBuffer(128, 128);
  for (let i = 0; i < buf.data.length; i += 4) {
    const v = hashByte(i);
    buf.data[i] = v & 0xff;
    buf.data[i + 1] = (v >>> 8) & 0xff;
    buf.data[i + 2] = (v >>> 16) & 0xff;
    buf.data[i + 3] = 255;
  }
  const before = [...buf.data];
  bloom(buf, {});
  for (let i = 0; i < buf.data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      assert.ok(buf.data[i + c] >= before[i + c], 'no pixel gets darker');
    }
    assert.equal(buf.data[i + 3], before[i + 3], 'alpha untouched');
  }
});

// --- vignette ---

test('vignette: the centre pixel is unchanged', () => {
  const buf = createBuffer(5, 5);
  clear(buf, 200, 100, 50);
  vignette(buf, 0.25);
  assert.deepEqual(getPixel(buf, 2, 2), [200, 100, 50, 255]);
});

test('vignette: the corners are darker by the given amount', () => {
  const buf = createBuffer(5, 5);
  clear(buf, 200, 100, 50);
  vignette(buf, 0.25);
  for (const [x, y] of [[0, 0], [4, 0], [0, 4], [4, 4]]) {
    const p = getPixel(buf, x, y);
    assert.ok(Math.abs(p[0] - 200 * 0.75) <= 1, `corner ${x},${y} r`);
    assert.ok(Math.abs(p[1] - 100 * 0.75) <= 1, `corner ${x},${y} g`);
    assert.ok(Math.abs(p[2] - 50 * 0.75) <= 1, `corner ${x},${y} b`);
  }
});

test('vignette: amount 0 changes nothing', () => {
  const buf = createBuffer(7, 5);
  clear(buf, 120, 130, 140);
  const before = [...buf.data];
  vignette(buf, 0);
  assert.deepEqual([...buf.data], before);
});

// --- speed at 1280x720 ---

test('speed: compositeLayer at 1280x720 under 60 ms', () => {
  const dst = createBuffer(1280, 720);
  clear(dst, 20, 24, 30);
  const layer = createBuffer(2560, 1440);
  clearLayer(layer);
  // A broad covered region so the inner loop has real work to do.
  fillPolygon(
    layer,
    [[200, 200], [2360, 200], [2360, 1240], [200, 1240]],
    [180, 170, 160],
  );
  const t0 = performance.now();
  compositeLayer(dst, layer);
  const ms = performance.now() - t0;
  assert.ok(ms < 60, `compositeLayer took ${ms.toFixed(1)} ms`);
});

test('speed: bloom at 1280x720 under 60 ms', () => {
  const buf = createBuffer(1280, 720);
  // Pseudo-random image with plenty of pixels above the threshold.
  for (let i = 0; i < buf.data.length; i += 4) {
    const v = hashByte(i);
    buf.data[i] = v & 0xff;
    buf.data[i + 1] = (v >>> 8) & 0xff;
    buf.data[i + 2] = (v >>> 16) & 0xff;
    buf.data[i + 3] = 255;
  }
  const t0 = performance.now();
  bloom(buf, {});
  const ms = performance.now() - t0;
  assert.ok(ms < 60, `bloom took ${ms.toFixed(1)} ms`);
});

test('speed: vignette at 1280x720 under 25 ms', () => {
  const buf = createBuffer(1280, 720);
  clear(buf, 90, 100, 120);
  const t0 = performance.now();
  vignette(buf);
  const ms = performance.now() - t0;
  assert.ok(ms < 25, `vignette took ${ms.toFixed(1)} ms`);
});