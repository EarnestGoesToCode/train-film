// Tests for T-031: edge coverage under the top-left fill rule and the reused
// scratch buffers of drawSmoothFace. The test quad is split along both
// diagonals across pixel centres, so exact coverage is the assertion: a pixel
// centre shared by two fan triangles must be painted exactly once, in either
// winding, at alpha 0.5 over black. No Node imports beyond node:test.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createBuffer, clear } from '../src/buffer.js';
import { createCamera } from '../src/camera.js';
import { drawSmoothFace } from '../src/smooth.js';

// A 64x64 camera at the origin looking down +z with fov 90: focal = 32, so a
// point at camera z = 4 lands on screen (32 + 8x, 32 - 8y).
function makeCam() {
  return createCamera({
    pos: [0, 0, 0],
    target: [0, 0, 1],
    width: 64,
    height: 64,
    fov: 90,
  });
}

const shade = () => [200, 100, 50];
// 0.5 * [200,100,50] over opaque black; double coverage would give
// [150,75,38,255] and no coverage [0,0,0,255], so all three are distinct.
const INSIDE = [100, 50, 25, 255];
const OUTSIDE = [0, 0, 0, 255];

// The same projection drawSmoothFace applies, so the reference coverage and
// the rasteriser agree to the last bit.
function project(cam, c) {
  return [
    cam.width / 2 + (cam.focal * c[0]) / c[2],
    cam.height / 2 - (cam.focal * c[1]) / c[2],
  ];
}

// A clipped vertex as drawSmoothFace expects: camera space, then world
// position and normal.
function vert(xc, yc, zc) {
  return [xc, yc, zc, xc, yc, zc, 0, 0, -1];
}

// The test quad: half a pixel outside the buffer on every side, so no pixel
// centre lies on an outer edge, while both diagonals run exactly through
// pixel centres — the fan's shared edges, where double coverage shows up.
function quadVerts() {
  const lo = -4.0625; // screen -0.5
  const hi = 4.0625; // screen 64.5
  const z = 4;
  return [vert(lo, hi, z), vert(hi, hi, z), vert(hi, lo, z), vert(lo, lo, z)];
}

test('the quad is covered exactly once in every winding and fan order', () => {
  const cam = makeCam();
  const q = quadVerts();
  // [0,1,2,3] and [0,3,2,1] fan along the main diagonal, [1,2,3,0] and
  // [3,2,1,0] along the anti-diagonal; the first two are clockwise on
  // screen, the last two counter-clockwise.
  const orders = [
    [0, 1, 2, 3],
    [1, 2, 3, 0],
    [3, 2, 1, 0],
    [0, 3, 2, 1],
  ];
  for (const order of orders) {
    const clipped = order.map((i) => q[i]);
    const buf = createBuffer(64, 64);
    clear(buf, 0, 0, 0);
    const ids = new Uint16Array(64 * 64);
    drawSmoothFace(buf, cam, { alpha: 0.5 }, clipped, shade, ids, 7, null);
    for (let i = 0; i < buf.data.length; i += 4) {
      assert.deepEqual(
        [...buf.data.subarray(i, i + 4)],
        INSIDE,
        `pixel ${i / 4} in order ${order} was not painted exactly once`,
      );
    }
    for (let i = 0; i < ids.length; i++) {
      assert.equal(ids[i], 7, `pixel ${i} in order ${order} lost its id`);
    }
  }
});

test('coverage is continuous across subpixel offsets', () => {
  const cam = makeCam();
  // Offsets chosen so ox-oy and ox+oy are non-integer: no pixel centre can
  // then lie exactly on any edge of the quad, and the reference below is
  // unambiguous.
  const offsets = [
    [0.13, 0.27],
    [0.41, 0.53],
    [0.67, 0.89],
  ];
  for (const [ox, oy] of offsets) {
    // Shift the quad by (ox, oy) in screen space: x by ox/8, y by -oy/8.
    const shifted = quadVerts().map((v) => [v[0] + ox / 8, v[1] - oy / 8, v[2], v[3], v[4], v[5], v[6], v[7], v[8]]);
    const screen = shifted.map((v) => project(cam, v));
    for (const order of [
      [0, 1, 2, 3],
      [3, 2, 1, 0],
    ]) {
      const clipped = order.map((i) => shifted[i]);
      const buf = createBuffer(64, 64);
      clear(buf, 0, 0, 0);
      const ids = new Uint16Array(64 * 64);
      drawSmoothFace(buf, cam, { alpha: 0.5 }, clipped, shade, ids, 3, null);
      for (let py = 0; py < 64; py++) {
        for (let px = 0; px < 64; px++) {
          const xc = px + 0.5;
          const yc = py + 0.5;
          // Strictly inside the quad: all four edge crosses positive, none
          // exactly zero.
          let inside = true;
          for (let k = 0; k < 4; k++) {
            const a = screen[k];
            const b = screen[(k + 1) % 4];
            const cross = (b[0] - a[0]) * (yc - a[1]) - (b[1] - a[1]) * (xc - a[0]);
            assert.notEqual(cross, 0, 'a pixel centre lies exactly on an edge');
            if (cross < 0) inside = false;
          }
          const i = (py * 64 + px) * 4;
          assert.deepEqual(
            [...buf.data.subarray(i, i + 4)],
            inside ? INSIDE : OUTSIDE,
            `pixel (${px},${py}) at offset ${ox},${oy} order ${order}`,
          );
          assert.equal(ids[py * 64 + px], inside ? 3 : 0);
        }
      }
    }
  }
});

test('the scratch buffers are deterministic after a resize', () => {
  const cam = makeCam();
  // A small quad fully inside the buffer: screen (10.5,10.5)..(20.5,20.5).
  const small = [
    vert(-2.6875, 2.6875, 4),
    vert(-1.4375, 2.6875, 4),
    vert(-1.4375, 1.4375, 4),
    vert(-2.6875, 1.4375, 4),
  ];
  const buf1 = createBuffer(64, 64);
  clear(buf1, 0, 0, 0);
  drawSmoothFace(buf1, cam, { alpha: 0.5 }, small, shade, null, 0, null);
  const R1 = Uint8ClampedArray.from(buf1.data);

  // A 40-vertex face grows the scratch from its 16-entry cap to 64.
  const big = [];
  for (let k = 0; k < 40; k++) {
    const a = (2 * Math.PI * k) / 40;
    big.push(vert(4 * Math.cos(a), 4 * Math.sin(a), 4));
  }
  const buf2 = createBuffer(64, 64);
  clear(buf2, 0, 0, 0);
  drawSmoothFace(buf2, cam, { alpha: 0.5 }, big, shade, null, 0, null);
  let painted = 0;
  for (let i = 0; i < buf2.data.length; i += 4) {
    if (buf2.data[i] !== 0) painted++;
  }
  assert.ok(painted > 1000, 'the big face did not paint');

  // The small quad again: identical bytes despite the grown scratch.
  const buf3 = createBuffer(64, 64);
  clear(buf3, 0, 0, 0);
  drawSmoothFace(buf3, cam, { alpha: 0.5 }, small, shade, null, 0, null);
  assert.deepEqual([...buf3.data], [...R1], 'the scratch resize changed output');
});

test('a face with zero normals still paints', () => {
  const cam = makeCam();
  const clipped = [
    [-2.6875, 2.6875, 4, -2.6875, 2.6875, 4, 0, 0, 0],
    [-1.4375, 2.6875, 4, -1.4375, 2.6875, 4, 0, 0, 0],
    [-1.4375, 1.4375, 4, -1.4375, 1.4375, 4, 0, 0, 0],
    [-2.6875, 1.4375, 4, -2.6875, 1.4375, 4, 0, 0, 0],
  ];
  const buf = createBuffer(64, 64);
  clear(buf, 0, 0, 0);
  let seenNormal = null;
  const countingShade = (f, n) => {
    if (seenNormal === null) seenNormal = [...n];
    return [200, 100, 50];
  };
  drawSmoothFace(buf, cam, { alpha: 0.5 }, clipped, countingShade, null, 0, null);
  assert.ok(seenNormal !== null, 'shade was never called');
  assert.deepEqual(seenNormal, [0, 0, 0], 'the zero normal was not passed through');
  for (let py = 10; py < 20; py++) {
    for (let px = 10; px < 20; px++) {
      const i = (py * 64 + px) * 4;
      assert.deepEqual([...buf.data.subarray(i, i + 4)], INSIDE);
    }
  }
});