import test from 'node:test';
import assert from 'node:assert/strict';

import { faceNormal, faceCentre, box, frustum, gableRoof } from '../src/mesh.js';
import { dot, sub } from '../src/vec3.js';

// Every face normal must point away from a point strictly inside the solid.
function assertNormalsOutward(faces, inside, msg) {
  assert.ok(faces.length > 0, `${msg}: no faces`);
  for (const [i, f] of faces.entries()) {
    const n = faceNormal(f);
    const c = faceCentre(f);
    const away = dot(n, sub(c, inside));
    assert.ok(away > 0, `${msg}: face ${i} normal points inward (dot=${away})`);
  }
}

test('faceNormal and faceCentre on a hand-made face', () => {
  const f = { pts: [[0, 0, 0], [1, 0, 0], [1, 1, 0]], colour: [0, 0, 0] };
  assert.deepEqual(faceNormal(f), [0, 0, 1]);
  assert.deepEqual(faceCentre(f), [2 / 3, 1 / 3, 0]);
});

test('box has 6 faces, all normals outward', () => {
  const min = [-2, 0, -3];
  const max = [4, 5, 3];
  const faces = box(min, max, [10, 20, 30]);
  assert.equal(faces.length, 6);
  const inside = [1, 2.5, 0];
  assertNormalsOutward(faces, inside, 'box');
  for (const f of faces) {
    assert.equal(f.pts.length, 4);
    assert.deepEqual(f.colour, [10, 20, 30]);
  }
});

test('frustum with caps has sides + 2 fan faces, all normals outward', () => {
  const faces = frustum([10, 5], 0, 20, 5, 3, 8, [200, 30, 30], true);
  // 8 side quads + 8 bottom-cap triangles + 8 top-cap triangles.
  assert.equal(faces.length, 24);
  // [10, 10, 5] is on the axis at mid height: strictly inside.
  assertNormalsOutward(faces, [10, 10, 5], 'frustum');
});

test('frustum without caps has only the side faces', () => {
  const faces = frustum([0, 0], 0, 10, 4, 4, 6, [1, 2, 3], false);
  assert.equal(faces.length, 6);
  assertNormalsOutward(faces, [0, 5, 0], 'frustum no caps');
});

test('frustum with r1 = 0 is a cone: triangles, no top cap, normals outward', () => {
  const faces = frustum([0, 0], 0, 12, 5, 0, 8, [90, 90, 90], true);
  // 8 side triangles + 8 bottom-cap triangles; the top cap is a point, omitted.
  assert.equal(faces.length, 16);
  for (const f of faces) {
    assert.equal(f.pts.length, 3);
  }
  // The axis at a third of the height is strictly inside the cone.
  assertNormalsOutward(faces, [0, 4, 0], 'cone');
});

test('gableRoof has 4 faces (2 quads + 2 triangles), normals outward', () => {
  // Ridge along x (10 > 7).
  const min = [-5, 0, -3.5];
  const max = [5, 6, 3.5];
  const faces = gableRoof(min, max, 2.5, [70, 75, 85]);
  assert.equal(faces.length, 4);
  const quads = faces.filter((f) => f.pts.length === 4);
  const tris = faces.filter((f) => f.pts.length === 3);
  assert.equal(quads.length, 2);
  assert.equal(tris.length, 2);
  // Mid height on the ridge line is strictly inside the roof solid.
  assertNormalsOutward(faces, [0, 6 + 1.25, 0], 'gableRoof along x');

  // Ridge along z when the z side is longer.
  const faces2 = gableRoof([-1, 0, -6], [1, 2, 6], 3, [1, 1, 1]);
  assert.equal(faces2.length, 4);
  assertNormalsOutward(faces2, [0, 2 + 1.5, 0], 'gableRoof along z');
});