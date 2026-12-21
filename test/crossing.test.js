// Tests for the pass-through: the train timing, the drone's crossing of the
// opening, and three consecutive frames around the entry. Times are derived
// from FPS, never hardcoded frame numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraAt, coachX, noseX } from '../src/timeline.js';
import { trainFaces } from '../src/train.js';
import { FPS, FRAMES } from '../src/film.js';
import { createBuffer } from '../src/buffer.js';
import { renderFrame } from '../src/scene.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Mean brightness (0..255) of a buffer, over the RGB channels.
function meanBrightness(buf) {
  let s = 0;
  const n = buf.data.length / 4;
  for (let i = 0; i < buf.data.length; i += 4) {
    s += (buf.data[i] + buf.data[i + 1] + buf.data[i + 2]) / 3;
  }
  return s / n;
}

// Mean absolute per-channel RGB difference between two buffers.
function meanDelta(a, b) {
  let s = 0;
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      s += Math.abs(a.data[i + c] - b.data[i + c]);
      n++;
    }
  }
  return s / n;
}

test('the nose leaves the portal at 6 s and runs at 20 m/s along +X', () => {
  assert.equal(noseX(6), 0);
  assert.equal(noseX(7), 20);
  assert.equal(noseX(0), -120);
});

test('the selected first coach is 32 m behind the nose', () => {
  for (const t of [0, 6, 10, 25.5, 30]) {
    assert.equal(coachX(t), noseX(t) - 32, `coachX at t=${t}`);
  }
});

test('no train is visible before the nose reaches the portal', () => {
  for (const t of [0, 3, 5.5, 5.9]) {
    assert.equal(trainFaces(t).length, 0, `train visible at t=${t}`);
  }
  assert.ok(trainFaces(6.5).length > 0, 'train missing after the portal');
});

test('the lens is within 0.05 m of the opening centre at 25.5 s', () => {
  const p = cameraAt(25.5 * FPS).pos;
  const c = [coachX(25.5), 34.4, -1.6];
  assert.ok(dist(p, c) < 0.05, `lens at ${p} is ${dist(p, c)} from ${c}`);
});

test('the camera crosses from outside to inside through the opening', () => {
  assert.ok(cameraAt(25.4 * FPS).pos[2] < -1.6, 'still outside at 25.4 s');
  assert.ok(cameraAt(25.6 * FPS).pos[2] > -1.6, 'still outside at 25.6 s');
});

test('at 28 s the camera is inside, settled and facing +X', () => {
  const cam = cameraAt(28 * FPS);
  assert.ok(Math.abs(cam.pos[2]) < 0.05, `z=${cam.pos[2]} not inside`);
  assert.ok(cam.forward[0] > 0.999, `forward ${cam.forward} not +X`);
  assert.ok(Math.abs(cam.forward[1]) < 0.01);
  assert.ok(Math.abs(cam.forward[2]) < 0.01);
});

test('adjacent camera forward vectors stay aligned across the whole film', () => {
  let prev = cameraAt(0).forward;
  for (let f = 1; f < FRAMES; f++) {
    const cur = cameraAt(f).forward;
    const d = dot(prev, cur);
    assert.ok(d > 0.999, `forward dot ${d} at frame ${f}`);
    prev = cur;
  }
});

test('at 28.5 s both ceiling strips glow in the top halves', () => {
  const b = createBuffer(320, 180);
  renderFrame(b, 28.5 * FPS);
  const w = b.width;
  const h = b.height;
  let left = 0;
  let right = 0;
  for (let y = 0; y < h / 2; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (b.data[i] <= 170 || b.data[i + 1] <= 130) continue;
      if (x < w / 2) left++;
      else right++;
    }
  }
  assert.ok(left > 0, 'no strip light in the top-left half');
  assert.ok(right > 0, 'no strip light in the top-right half');
});

test('three frames around the entry show a lit cabin that changes smoothly', () => {
  const frames = [1529, 1530, 1531];
  const bufs = [];
  const times = [];
  for (const f of frames) {
    const started = performance.now();
    const b = createBuffer(320, 180);
    renderFrame(b, f);
    times.push(performance.now() - started);
    bufs.push(b);
  }
  // The cabin is lit and nonempty in every frame around the entry.
  for (let i = 0; i < bufs.length; i++) {
    const m = meanBrightness(bufs[i]);
    assert.ok(m > 40, `frame ${frames[i]} cabin not lit (mean ${m.toFixed(1)})`);
  }
  // Consecutive frames differ by less than 12 mean absolute RGB.
  assert.ok(meanDelta(bufs[0], bufs[1]) < 12, 'delta 1529->1530 too large');
  assert.ok(meanDelta(bufs[1], bufs[2]) < 12, 'delta 1530->1531 too large');
  // The frames are not identical bytes.
  assert.notDeepEqual(bufs[0].data, bufs[1].data, '1529 and 1530 identical');
  assert.notDeepEqual(bufs[1].data, bufs[2].data, '1530 and 1531 identical');
  // Repeatability: the same frame twice gives the same bytes.
  const again = createBuffer(320, 180);
  renderFrame(again, 1530);
  assert.deepEqual(again.data, bufs[1].data, 'render is not repeatable');
  // Report timings.
  console.log(
    `crossing render timings (320x180): ` +
      frames.map((f, i) => `${f}=${times[i].toFixed(1)}ms`).join(' '),
  );
});