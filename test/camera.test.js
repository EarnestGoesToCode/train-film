import test from 'node:test';
import assert from 'node:assert/strict';

import { createCamera, worldToCamera, project, screenRay, horizonY } from '../src/camera.js';
import { dot, length } from '../src/vec3.js';
import { degToRad } from '../src/mathutil.js';

function assertClose(actual, expected, msg = '') {
  assert.ok(
    Math.abs(actual - expected) < 1e-6,
    `${msg} expected ${expected}, got ${actual}`,
  );
}

test('createCamera builds the expected basis for the default camera', () => {
  const cam = createCamera({ pos: [0, 0, 0], target: [0, 0, 1] });
  assert.deepEqual(cam.right, [1, 0, 0]);
  assert.deepEqual(cam.up, [0, 1, 0]);
  assert.deepEqual(cam.forward, [0, 0, 1]);
  assert.equal(cam.fov, 50);
  assert.equal(cam.width, 1280);
  assert.equal(cam.height, 720);
  assert.equal(cam.near, 0.1);
  assert.equal(cam.focal, 360 / Math.tan(degToRad(50) / 2));
});

test('a point straight ahead projects to exactly the screen centre', () => {
  const cam = createCamera({ pos: [0, 0, 0], target: [0, 0, 1] });
  const r = project(cam, [0, 0, 100]);
  assert.equal(r.x, 640);
  assert.equal(r.y, 360);
  assert.equal(r.depth, 100);
  assert.equal(r.scale, cam.focal / 100);
});

test('a point to the right projects right of centre; a point above projects above', () => {
  const cam = createCamera({ pos: [0, 0, 0], target: [0, 0, 1] });
  assert.ok(project(cam, [10, 0, 100]).x > 640);
  assert.ok(project(cam, [0, 10, 100]).y < 360);
});

test('perspective: twice the depth halves the offset from centre and the scale', () => {
  const cam = createCamera({ pos: [0, 0, 0], target: [0, 0, 1] });
  const nearPt = project(cam, [10, 0, 100]);
  const farPt = project(cam, [10, 0, 200]);
  assertClose(farPt.x - 640, (nearPt.x - 640) / 2, 'x offset');
  assertClose(farPt.scale, nearPt.scale / 2, 'scale');
});

test('points behind the camera, or at depth exactly near, project to null', () => {
  const cam = createCamera({ pos: [0, 0, 0], target: [0, 0, 1] });
  assert.equal(project(cam, [0, 0, -100]), null);
  assert.equal(project(cam, [0, 0, cam.near]), null);
});

test('fov 60: a point on the top edge of the view projects to y = 0', () => {
  const cam = createCamera({ pos: [0, 0, 0], target: [0, 0, 1], fov: 60 });
  const d = 100;
  const r = project(cam, [0, d * Math.tan(degToRad(30)), d]);
  assert.ok(r !== null);
  assertClose(r.y, 0, 'y');
});

test('round trip: project of pos + screenRay * 100 gives back the pixel', () => {
  const cam = createCamera({ pos: [0, 0, 0], target: [0, 0, 1] });
  const pixels = [
    [640, 360],
    [0, 0],
    [1279, 719],
    [321, 123],
    [900, 500],
  ];
  for (const [sx, sy] of pixels) {
    const dir = screenRay(cam, sx, sy);
    const p = [
      cam.pos[0] + dir[0] * 100,
      cam.pos[1] + dir[1] * 100,
      cam.pos[2] + dir[2] * 100,
    ];
    const r = project(cam, p);
    assert.ok(r !== null, `pixel (${sx}, ${sy}) must be in front of the camera`);
    assertClose(r.x, sx, `x for pixel (${sx}, ${sy})`);
    assertClose(r.y, sy, `y for pixel (${sx}, ${sy})`);
  }
});

test('a non-origin, non-axis-aligned camera', () => {
  const cam = createCamera({ pos: [10, 5, -20], target: [0, 0, 30] });
  // The target projects to the centre.
  const r = project(cam, cam.target);
  assert.ok(r !== null);
  assertClose(r.x, 640, 'x');
  assertClose(r.y, 360, 'y');
  // right, up, forward are unit length and mutually perpendicular.
  assertClose(length(cam.right), 1, '|right|');
  assertClose(length(cam.up), 1, '|up|');
  assertClose(length(cam.forward), 1, '|forward|');
  assertClose(dot(cam.right, cam.up), 0, 'right.up');
  assertClose(dot(cam.right, cam.forward), 0, 'right.forward');
  assertClose(dot(cam.up, cam.forward), 0, 'up.forward');
});

test('horizonY: level camera, camera looking down, and a far sea-level point', () => {
  // Level camera: the horizon sits at height / 2.
  const level = createCamera({ pos: [0, 10, 0], target: [0, 10, 100] });
  assertClose(horizonY(level), 360, 'level horizon');

  // Camera looking down: the horizon is above the centre (screen y < height / 2).
  const down = createCamera({ pos: [0, 10, 0], target: [0, 0, 10] });
  assert.ok(horizonY(down) < 360, 'looking-down horizon must be above centre');

  // A far sea-level point straight ahead projects within 1 pixel of horizonY.
  const far = project(down, [0, 0, 1e7]);
  assert.ok(far !== null);
  assert.ok(
    Math.abs(far.y - horizonY(down)) < 1,
    `far point y ${far.y} vs horizon ${horizonY(down)}`,
  );
});

test('camera functions do not mutate their inputs', () => {
  // ES modules are strict mode, so writing to a frozen array throws.
  const pos = Object.freeze([10, 5, -20]);
  const target = Object.freeze([0, 0, 30]);
  const up = Object.freeze([0, 1, 0]);
  const cam = createCamera({ pos, target, up });
  const p = Object.freeze([1, 2, 3]);

  worldToCamera(cam, p);
  project(cam, p);
  screenRay(cam, 640, 360);
  horizonY(cam);

  assert.deepEqual(pos, [10, 5, -20]);
  assert.deepEqual(target, [0, 0, 30]);
  assert.deepEqual(up, [0, 1, 0]);
  assert.deepEqual(p, [1, 2, 3]);
});