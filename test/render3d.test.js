import test from 'node:test';
import assert from 'node:assert/strict';

import { createBuffer, clear, getPixel } from '../src/buffer.js';
import { createCamera, project } from '../src/camera.js';
import { drawFaces } from '../src/render3d.js';

// A 64x64 camera at the origin looking down +z with fov 90: focal = 32.
function makeCam() {
  return createCamera({
    pos: [0, 0, 0],
    target: [0, 0, 1],
    width: 64,
    height: 64,
    fov: 90,
  });
}

// A quad in the x-y plane at the given z, wound so its normal is -z
// (facing the camera at the origin).
function quadAt(z, half, colour) {
  return {
    pts: [
      [-half, -half, z],
      [-half, half, z],
      [half, half, z],
      [half, -half, z],
    ],
    colour,
  };
}

test('a near face covers a far face whichever order they are passed in', () => {
  const cam = makeCam();
  const near = quadAt(10, 5, [255, 0, 0]); // covers screen [16,48) x [16,48)
  const far = quadAt(20, 20, [0, 0, 255]); // covers the whole buffer

  const bufA = createBuffer(64, 64);
  clear(bufA, 0, 0, 0);
  const drawnA = drawFaces(bufA, cam, [far, near]);
  assert.equal(drawnA, 2);

  const bufB = createBuffer(64, 64);
  clear(bufB, 0, 0, 0);
  const drawnB = drawFaces(bufB, cam, [near, far]);
  assert.equal(drawnB, 2);

  // Both orders give the same picture: the near (red) face on top.
  assert.deepEqual([...bufA.data], [...bufB.data]);
  const centre = (32 * 64 + 32) * 4;
  assert.deepEqual([...bufA.data.subarray(centre, centre + 4)], [255, 0, 0, 255]);
  // The far face still shows at the corners of the buffer.
  const corner = 0;
  assert.deepEqual([...bufA.data.subarray(corner, corner + 4)], [0, 0, 255, 255]);
});

test('a face pointing away is not drawn', () => {
  const cam = makeCam();
  // Wound the other way: normal +z, pointing away from the camera.
  const away = {
    pts: [
      [-5, -5, 10],
      [5, -5, 10],
      [5, 5, 10],
      [-5, 5, 10],
    ],
    colour: [255, 0, 0],
  };
  const buf = createBuffer(64, 64);
  clear(buf, 0, 0, 0);
  const drawn = drawFaces(buf, cam, [away]);
  assert.equal(drawn, 0);
  for (let i = 0; i < buf.data.length; i += 4) {
    assert.deepEqual([...buf.data.subarray(i, i + 4)], [0, 0, 0, 255]);
  }
});

test('a face fully behind the camera is skipped', () => {
  const cam = makeCam();
  // At z = -10 with a +z normal it survives backface culling, but the
  // near-plane clip must remove it entirely.
  const behind = {
    pts: [
      [-5, -5, -10],
      [5, -5, -10],
      [5, 5, -10],
      [-5, 5, -10],
    ],
    colour: [255, 0, 0],
  };
  const buf = createBuffer(64, 64);
  clear(buf, 9, 9, 9);
  const drawn = drawFaces(buf, cam, [behind]);
  assert.equal(drawn, 0);
  for (let i = 0; i < buf.data.length; i += 4) {
    assert.deepEqual([...buf.data.subarray(i, i + 4)], [9, 9, 9, 255]);
  }
});

test('a face crossing the near plane draws some pixels and does not throw', () => {
  const cam = makeCam();
  // Two corners at z = -5 (behind), two at z = 10 (in front).
  const crossing = {
    pts: [
      [-2, -2, -5],
      [-2, 2, 10],
      [2, 2, 10],
      [2, -2, -5],
    ],
    colour: [200, 100, 50],
  };
  const buf = createBuffer(64, 64);
  clear(buf, 0, 0, 0);
  const drawn = drawFaces(buf, cam, [crossing]);
  assert.equal(drawn, 1);
  let changed = 0;
  for (let i = 0; i < buf.data.length; i += 4) {
    if (buf.data[i] !== 0 || buf.data[i + 1] !== 0 || buf.data[i + 2] !== 0) changed++;
  }
  assert.ok(changed > 0, 'expected some pixels to be drawn');
});

test('shade is called and its colour is used', () => {
  const cam = makeCam();
  const face = quadAt(10, 5, [255, 0, 0]);
  const calls = [];
  const shade = (f, normal, centre, depth) => {
    calls.push({ f, normal, centre, depth });
    return [0, 255, 0];
  };
  const buf = createBuffer(64, 64);
  clear(buf, 0, 0, 0);
  const drawn = drawFaces(buf, cam, [face], shade);
  assert.equal(drawn, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].f, face);
  assert.ok(Math.abs(calls[0].normal[2] + 1) < 1e-9, 'normal faces the camera');
  assert.ok(Math.abs(calls[0].centre[2] - 10) < 1e-9, 'centre is the face centre');
  assert.ok(Math.abs(calls[0].depth - 10) < 1e-9, 'depth is the camera depth');
  const centre = (32 * 64 + 32) * 4;
  assert.deepEqual([...buf.data.subarray(centre, centre + 4)], [0, 255, 0, 255]);
});

test('sortBias paints a small face after the wall it sits on', () => {
  // A 10 x 7 m wall at z = 0 facing -z, and a small quad 0.05 m in front of
  // it near the wall's far (+x) end. The camera looks from an angle, so the
  // small quad's centre is DEEPER than the wall's centre: painted by centre
  // depth alone the wall would cover it. A sortBias pulls the small quad
  // towards the camera for sorting, so it is painted after the wall.
  const wall = { pts: [[5, 0, 0], [-5, 0, 0], [-5, 7, 0], [5, 7, 0]], colour: [200, 40, 40] };
  const small = {
    pts: [[4.6, 3, -0.05], [3.4, 3, -0.05], [3.4, 4.4, -0.05], [4.6, 4.4, -0.05]],
    colour: [40, 200, 40],
  };
  const cam = createCamera({ pos: [-8, 3.5, -20], target: [0, 3.5, 0], fov: 40 });

  // The setup really does put the small quad's centre deeper than the wall's.
  const pw = project(cam, [0, 3.5, 0]);
  const ps = project(cam, [4, 3.7, -0.05]);
  assert.ok(ps.depth > pw.depth, 'the small quad centre must be deeper than the wall centre');

  const buf = createBuffer(1280, 720);
  clear(buf, 0, 0, 0);
  drawFaces(buf, cam, [wall, small]);
  // Without sortBias the wall is painted over the small quad.
  assert.deepEqual(getPixel(buf, Math.round(ps.x), Math.round(ps.y)), [200, 40, 40, 255]);

  const buf2 = createBuffer(1280, 720);
  clear(buf2, 0, 0, 0);
  drawFaces(buf2, cam, [wall, { ...small, sortBias: 6 }]);
  // With sortBias: 6 the small quad is painted after the wall and shows.
  assert.deepEqual(getPixel(buf2, Math.round(ps.x), Math.round(ps.y)), [40, 200, 40, 255]);
});

// --- T-012: the ids map ---

test('drawFaces with ids tags every pixel with the index of its face + 1', () => {
  const cam = makeCam();
  const near = quadAt(10, 5, [255, 0, 0]); // faces array index 0
  const far = quadAt(20, 20, [0, 0, 255]); // faces array index 1

  // With ids.
  const bufA = createBuffer(64, 64);
  clear(bufA, 0, 0, 0);
  const ids = new Uint16Array(64 * 64);
  const drawn = drawFaces(bufA, cam, [near, far], null, ids);
  assert.equal(drawn, 2);
  // Without ids: the picture must be identical.
  const bufB = createBuffer(64, 64);
  clear(bufB, 0, 0, 0);
  drawFaces(bufB, cam, [near, far]);
  assert.deepEqual([...bufA.data], [...bufB.data]);

  // The near face (index 0) covers [16,48) x [16,48): those hold 1.
  for (let y = 16; y < 48; y++) {
    for (let x = 16; x < 48; x++) {
      assert.equal(ids[y * 64 + x], 1, `pixel ${x},${y}`);
    }
  }
  // The far face shows elsewhere on screen and holds 2.
  assert.equal(ids[0], 2, 'top-left corner shows the far face');
  assert.equal(ids[63], 2);
  assert.equal(ids[63 * 64], 2);
  // Just outside the near face the far face still shows.
  assert.equal(ids[15 * 64 + 32], 2);
  assert.equal(ids[48 * 64 + 32], 2);
});

test('drawFaces with ids leaves empty pixels at 0', () => {
  const cam = makeCam();
  const near = quadAt(10, 5, [255, 0, 0]);
  const buf = createBuffer(64, 64);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(64 * 64);
  drawFaces(buf, cam, [near], null, ids);
  // Inside the quad: 1. Outside it: nothing is drawn, so 0.
  assert.equal(ids[32 * 64 + 32], 1);
  assert.equal(ids[0], 0);
  assert.equal(ids[63 * 64 + 63], 0);
  assert.equal(ids[15 * 64 + 32], 0);
});