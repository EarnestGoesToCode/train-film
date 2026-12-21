// Tests for T-004: the value noise, the visible moon, the valley passes, and
// the smoothness / speed requirements. No Node imports beyond node:test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { vnoise, fbm } from '../src/noise.js';
import { createBuffer } from '../src/buffer.js';
import { renderFrame, renderLayers, WIDTH, HEIGHT } from '../src/scene.js';
import { cameraAt } from '../src/timeline.js';
import { project } from '../src/camera.js';
import { VISIBLE_MOON_DIR } from '../src/sky.js';
import { add, scale } from '../src/vec3.js';

// --- value noise ---

test('vnoise is deterministic: the same inputs give the same value', () => {
  for (let i = 0; i < 40; i++) {
    const x = i * 0.37 - 5;
    const z = i * 0.61 + 2;
    assert.equal(vnoise(x, z), vnoise(x, z));
  }
});

test('vnoise stays in 0..1 over a wide range, including negatives', () => {
  for (let i = 0; i < 400; i++) {
    const x = (i % 40) - 20 + (i % 7) * 0.13;
    const z = ((i * 13) % 40) - 20 + (i % 5) * 0.29;
    const v = vnoise(x, z);
    assert.ok(v >= 0 && v <= 1, `vnoise(${x}, ${z}) = ${v} out of range`);
  }
});

test('vnoise is continuous: neighbouring samples differ only slightly', () => {
  // Walk a line in small steps; the cubic interpolation means consecutive
  // samples never jump, so the max step is bounded well below the field range.
  let maxStep = 0;
  let prev = vnoise(0, 3.7);
  for (let x = 0.05; x < 24; x += 0.05) {
    const v = vnoise(x, 3.7);
    maxStep = Math.max(maxStep, Math.abs(v - prev));
    prev = v;
  }
  assert.ok(maxStep < 0.2, `a step of ${maxStep.toFixed(3)} is too jumpy`);
});

test('vnoise is continuous across a cell boundary', () => {
  // Approaching an integer cell edge from either side gives the same value.
  for (const edge of [3, 7, -2]) {
    const a = vnoise(edge - 1e-6, 1.5);
    const b = vnoise(edge + 1e-6, 1.5);
    assert.ok(Math.abs(a - b) < 1e-4, `seam at x=${edge}: ${a} vs ${b}`);
  }
});

test('fbm is deterministic and in 0..1', () => {
  assert.equal(fbm(2.5, 4.5, 3), fbm(2.5, 4.5, 3));
  for (let i = 0; i < 30; i++) {
    const v = fbm(i * 0.7, i * 1.3, 3);
    assert.ok(v >= 0 && v <= 1, `fbm out of range: ${v}`);
  }
});

// --- the visible moon ---

test('the visible moon is a bright disc, upper right, at the opening', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  renderFrame(buf, 0);
  const cam = cameraAt(0, WIDTH, HEIGHT);
  const mp = project(cam, add(cam.pos, scale(VISIBLE_MOON_DIR, 2000)));
  assert.ok(mp, 'the moon direction projects in front of the camera');
  const x = Math.round(mp.x);
  const y = Math.round(mp.y);
  // Upper right of the opening frame.
  assert.ok(x > WIDTH / 2, `moon x=${x} is not right of centre`);
  assert.ok(y < HEIGHT / 2, `moon y=${y} is not above centre`);
  // The core is a crisp bright disc: sample a small patch and require the
  // brightest pixel to be near-white (and not covered by a mountain).
  let best = 0;
  for (let dy = -6; dy <= 6; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      const i = ((y + dy) * WIDTH + (x + dx)) * 4;
      best = Math.max(best, buf.data[i] + buf.data[i + 1] + buf.data[i + 2]);
    }
  }
  assert.ok(best > 600, `the moon core is too dim (${best}); mountains may cover it`);
});

// --- the valley passes ---

test('ice and terrain are drawn even with models: false', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  renderLayers(buf, 0, { models: false });
  const d = buf.data;
  const gp = (x, y) => {
    const i = (y * WIDTH + x) * 4;
    return [d[i], d[i + 1], d[i + 2]];
  };
  // The lower centre is frozen river ice: a cold blue well above the base.
  const ice = gp(640, 600);
  assert.ok(ice[2] > ice[0], `lower centre is not cold blue: ${ice}`);
  assert.ok(ice[2] > 40, `lower centre is too dark to be ice: ${ice}`);
  // There is terrain above the horizon line (peaks / cliff), not just sky.
  let terrain = 0;
  for (let y = 140; y < 250; y += 5) {
    for (let x = 500; x < 1200; x += 17) {
      const c = gp(x, y);
      if (c[2] > 30) terrain++;
    }
  }
  assert.ok(terrain > 50, 'no terrain pixels above the horizon with models:false');
});

test('three neighbouring opening frames change slowly but are not identical', () => {
  const frames = [0, 1, 2].map((f) => {
    const buf = createBuffer(WIDTH, HEIGHT);
    renderFrame(buf, f);
    return buf.data;
  });
  const meanChange = (a, b) => {
    let sum = 0;
    for (let i = 0; i < a.length; i += 4) {
      sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    }
    return sum / (a.length / 4) / 3;
  };
  assert.ok(meanChange(frames[0], frames[1]) < 6, 'frames 0 and 1 change too fast');
  assert.ok(meanChange(frames[1], frames[2]) < 6, 'frames 1 and 2 change too fast');
  // Neighbouring frames are not byte-identical: the drone is moving.
  let differs = false;
  for (let i = 0; i < frames[0].length; i++) {
    if (frames[0][i] !== frames[1][i]) {
      differs = true;
      break;
    }
  }
  assert.ok(differs, 'frames 0 and 1 are byte-identical');
});

test('a measured 1280x720 frame renders in under one second', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  const started = performance.now();
  renderFrame(buf, 0);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 1000, `a frame took ${elapsed.toFixed(1)} ms`);
});