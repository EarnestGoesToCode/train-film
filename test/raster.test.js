import test from 'node:test';
import assert from 'node:assert/strict';

import { createBuffer } from '../src/buffer.js';
import { clear } from '../src/buffer.js';
import { fillPolygon } from '../src/raster.js';

function changedPixels(buf) {
  // Count pixels that are not the cleared colour (0,0,0,255).
  let n = 0;
  for (let i = 0; i < buf.data.length; i += 4) {
    if (buf.data[i] !== 0 || buf.data[i + 1] !== 0 || buf.data[i + 2] !== 0) n++;
  }
  return n;
}

test('a 10x10 axis-aligned square at integer corners fills exactly 100 pixels', () => {
  const buf = createBuffer(12, 12);
  clear(buf, 0, 0, 0);
  fillPolygon(buf, [[0, 0], [10, 0], [10, 10], [0, 10]], [200, 100, 50]);
  assert.equal(changedPixels(buf), 100);
  // Exactly the pixels whose centres lie in [0,10) x [0,10).
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 12; x++) {
      const i = (y * 12 + x) * 4;
      const inside = x < 10 && y < 10;
      if (inside) {
        assert.deepEqual([...buf.data.subarray(i, i + 4)], [200, 100, 50, 255]);
      } else {
        assert.deepEqual([...buf.data.subarray(i, i + 4)], [0, 0, 0, 255]);
      }
    }
  }
});

test('a concave L shape fills the exact expected count', () => {
  // 10x10 square minus the 5x5 block at rows 0..4, cols 5..9 -> 75 pixels.
  const buf = createBuffer(12, 12);
  clear(buf, 0, 0, 0);
  const pts = [[0, 0], [10, 0], [10, 5], [5, 5], [5, 10], [0, 10]];
  fillPolygon(buf, pts, [10, 200, 30]);
  assert.equal(changedPixels(buf), 75);
});

test('two triangles sharing a diagonal leave no pixel untouched and none blended twice', () => {
  const buf = createBuffer(10, 10);
  clear(buf, 0, 0, 0);
  // Union is the 10x10 square; the shared edge is the diagonal (0,0)-(10,10).
  fillPolygon(buf, [[0, 0], [10, 0], [10, 10]], [255, 255, 255], 0.5);
  fillPolygon(buf, [[0, 0], [0, 10], [10, 10]], [255, 255, 255], 0.5);
  for (let i = 0; i < buf.data.length; i += 4) {
    const r = buf.data[i];
    // Single blend of white at 0.5 over black is ~128.
    // A pixel blended twice would be ~192; an untouched pixel is 0.
    assert.ok(r >= 100 && r <= 160, `pixel ${i / 4} has r=${r}, expected one blend`);
  }
});

test('a huge polygon with points at +-1e6 fills the whole buffer, fast, without throwing', () => {
  const buf = createBuffer(64, 64);
  clear(buf, 0, 0, 0);
  const started = performance.now();
  fillPolygon(
    buf,
    [[-1e6, -1e6], [1e6, -1e6], [1e6, 1e6], [-1e6, 1e6]],
    [7, 8, 9],
  );
  const elapsed = performance.now() - started;
  assert.equal(changedPixels(buf), 64 * 64);
  assert.ok(elapsed < 100, `took ${elapsed.toFixed(1)} ms, expected under 100 ms`);
});

test('a polygon fully off-screen changes nothing', () => {
  const buf = createBuffer(16, 16);
  clear(buf, 40, 50, 60);
  const before = [...buf.data];
  fillPolygon(buf, [[100, 100], [200, 100], [200, 200], [100, 200]], [1, 2, 3]);
  fillPolygon(buf, [[10, -100], [20, -100], [20, -50], [10, -50]], [1, 2, 3]);
  fillPolygon(buf, [[-300, 10], [-200, 10], [-200, 20], [-300, 20]], [1, 2, 3]);
  assert.deepEqual([...buf.data], before);
});

test('alpha 1 writes the colour exactly; alpha below 1 blends', () => {
  const buf = createBuffer(4, 4);
  clear(buf, 100, 100, 100);
  fillPolygon(buf, [[0, 0], [4, 0], [4, 4], [0, 4]], [200, 100, 50], 1);
  for (let i = 0; i < buf.data.length; i += 4) {
    assert.deepEqual([...buf.data.subarray(i, i + 4)], [200, 100, 50, 255]);
  }
  clear(buf, 0, 0, 0);
  fillPolygon(buf, [[0, 0], [4, 0], [4, 4], [0, 4]], [200, 100, 50], 0.5);
  for (let i = 0; i < buf.data.length; i += 4) {
    // 200*0.5 + 0 = 100, 100*0.5 = 50, 50*0.5 = 25.
    assert.deepEqual([...buf.data.subarray(i, i + 4)], [100, 50, 25, 255]);
  }
});

// --- T-012: the ids map ---

test('fillPolygon with ids writes the id on exactly the pixels it colours', () => {
  const buf = createBuffer(12, 12);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(12 * 12);
  fillPolygon(buf, [[0, 0], [10, 0], [10, 10], [0, 10]], [200, 100, 50], 1, ids, 7);
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 12; x++) {
      const i = y * 12 + x;
      const inside = x < 10 && y < 10;
      if (inside) {
        assert.equal(ids[i], 7, `pixel ${i} should hold id 7`);
        assert.deepEqual([...buf.data.subarray(i * 4, i * 4 + 4)], [200, 100, 50, 255]);
      } else {
        assert.equal(ids[i], 0, `pixel ${i} outside the polygon must keep id 0`);
        assert.deepEqual([...buf.data.subarray(i * 4, i * 4 + 4)], [0, 0, 0, 255]);
      }
    }
  }
});

test('fillPolygon with ids and alpha blends the colour and still writes the id', () => {
  const buf = createBuffer(8, 8);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(8 * 8);
  fillPolygon(buf, [[2, 2], [6, 2], [6, 6], [2, 6]], [100, 100, 100], 0.5, ids, 3);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const i = y * 8 + x;
      const inside = x >= 2 && x < 6 && y >= 2 && y < 6;
      assert.equal(ids[i], inside ? 3 : 0, `pixel ${i}`);
      if (inside) {
        assert.deepEqual([...buf.data.subarray(i * 4, i * 4 + 4)], [50, 50, 50, 255]);
      }
    }
  }
});

test('fillPolygon without ids behaves as before: the same picture, no ids touched', () => {
  const pts = [[1, 1], [11, 1], [11, 11], [1, 11]];
  // Old call shape (four arguments) still fills the same pixels.
  const bufA = createBuffer(12, 12);
  clear(bufA, 0, 0, 0);
  fillPolygon(bufA, pts, [10, 200, 30]);
  // The same polygon with ids gives an identical picture.
  const bufB = createBuffer(12, 12);
  clear(bufB, 0, 0, 0);
  const ids = new Uint16Array(12 * 12);
  fillPolygon(bufB, pts, [10, 200, 30], 1, ids, 5);
  assert.deepEqual([...bufA.data], [...bufB.data]);
  assert.equal(changedPixels(bufA), changedPixels(bufB));
  // A second fill overwrites the ids of the pixels it colours.
  const ids2 = new Uint16Array(12 * 12);
  fillPolygon(bufB, [[5, 5], [9, 5], [9, 9], [5, 9]], [10, 200, 30], 1, ids2, 9);
  assert.equal(ids2[6 * 12 + 6], 9, 'the overlap holds the newer id');
  assert.equal(ids2[2 * 12 + 2], 0, 'pixels the second fill does not colour keep 0');
});