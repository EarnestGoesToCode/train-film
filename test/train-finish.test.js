// Tests for the finished train exterior (T-012). The near-side amber bays of
// the selected coach read warm around every visible centre at 17.4, 19 and
// 20.5 s; the selected opening stays clear, framed and visible; the body reads
// midnight blue on the near wall; three consecutive frames around 19 s change
// smoothly; and a complete frame including the shutter stays under the 2 s
// budget. Times are derived from FPS, never hardcoded frame numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuffer } from '../src/buffer.js';
import { renderFrame } from '../src/scene.js';
import { cameraAt, coachX, noseX } from '../src/timeline.js';
import { project } from '../src/camera.js';
import { FPS } from '../src/film.js';
import { trainFaces, bayDressing } from '../src/train.js';

// The bay geometry, identical to src/train.js.
const BAY_W = 1.48;
const BAY_H = 1.28;
const BAY_Y = 34.4;
const HALF_W = 1.6;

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

// Colours along a horizontal line of world points (used to compare the lower
// edge of two bays). Off-screen points are skipped.
function stripColors(buf, cam, xc, y, z) {
  const out = [];
  for (let sx = -0.6; sx <= 0.61; sx += 0.1) {
    const pr = project(cam, [xc + sx, y, z]);
    if (!pr) continue;
    const px = Math.round(pr.x);
    const py = Math.round(pr.y);
    if (px < 0 || py < 0 || px >= buf.width || py >= buf.height) continue;
    const i = (py * buf.width + px) * 4;
    out.push([buf.data[i], buf.data[i + 1], buf.data[i + 2]]);
  }
  return out;
}

// Mean RGB of a 5x5 patch around the projection of one world point.
function patch(buf, cam, p) {
  const pr = project(cam, p);
  assert.ok(pr, 'the sample point is behind the lens');
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const px = Math.round(pr.x) + dx;
      const py = Math.round(pr.y) + dy;
      if (px < 0 || py < 0 || px >= buf.width || py >= buf.height) continue;
      const i = (py * buf.width + px) * 4;
      r += buf.data[i];
      g += buf.data[i + 1];
      b += buf.data[i + 2];
      n++;
    }
  }
  assert.ok(n > 0, 'the sample point is off-screen');
  return [r / n, g / n, b / n];
}

test('the near-side amber bays read warm around every visible centre', () => {
  for (const t of [17.4, 19, 20.5]) {
    const frame = t * FPS;
    const buf = createBuffer(640, 360);
    renderFrame(buf, frame);
    const cam = cameraAt(frame, 640, 360);
    const cx = coachX(t);
    let visible = 0;
    for (let k = -4; k <= 4; k++) {
      if (k === 0) continue; // the opening is not an ordinary bay
      const pr = project(cam, [cx + 2 * k, BAY_Y, -HALF_W]);
      if (!pr || pr.x < 2 || pr.x > 638 || pr.y < 2 || pr.y > 358) continue;
      visible++;
      const c = patch(buf, cam, [cx + 2 * k, BAY_Y, -HALF_W]);
      assert.ok(
        c[0] > 180 && c[1] > 120 && c[2] < 120 && c[0] - c[2] > 90,
        `bay ${k} at t=${t} s is not warm: ${c}`,
      );
    }
    assert.ok(visible >= 4, `only ${visible} ordinary bays in frame at t=${t} s`);
  }
});

test('the selected opening stays clear, framed and visible at 19 s', () => {
  const frame = 19 * FPS;
  const buf = createBuffer(640, 360);
  renderFrame(buf, frame);
  const cam = cameraAt(frame, 640, 360);
  const cx = coachX(19);
  // The four aperture corners: all in front of the lens, and a real rectangle
  // on screen at a sane aspect.
  const corners = [
    [cx - BAY_W / 2, BAY_Y - BAY_H / 2, -HALF_W],
    [cx + BAY_W / 2, BAY_Y - BAY_H / 2, -HALF_W],
    [cx + BAY_W / 2, BAY_Y + BAY_H / 2, -HALF_W],
    [cx - BAY_W / 2, BAY_Y + BAY_H / 2, -HALF_W],
  ].map((p) => project(cam, p));
  for (const c of corners) assert.ok(c, 'an aperture corner is behind the lens');
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  assert.ok(w > 20 && h > 15, `the aperture is too small on screen: ${w}x${h}`);
  const aspect = w / h;
  assert.ok(aspect > 0.6 && aspect < 2.0, `the aperture aspect is off: ${aspect}`);
  // The aperture is a real hole: what it shows (the cabin beyond, warm or the
  // cold far pane) must differ from the painted wall beside it, so the
  // opening reads as an opening and not as a blank rectangle.
  const centre = patch(buf, cam, [cx, BAY_Y, -HALF_W]);
  const wall = patch(buf, cam, [cx + 1.05, BAY_Y, -HALF_W]);
  const delta =
    (Math.abs(centre[0] - wall[0]) + Math.abs(centre[1] - wall[1]) + Math.abs(centre[2] - wall[2])) / 3;
  assert.ok(delta > 8, `the opening reads like the wall: centre ${centre} wall ${wall}`);
});

test('the body reads midnight blue on the near wall at 19 s', () => {
  const frame = 19 * FPS;
  const buf = createBuffer(640, 360);
  renderFrame(buf, frame);
  const cam = cameraAt(frame, 640, 360);
  const cx = coachX(19);
  // Two clear wall probes, one low between the pinstripes and the sill, one
  // mid-height between the bays.
  for (const p of [
    [cx + 1.05, 33.45, -HALF_W],
    [cx + 1.05, 34.6, -HALF_W],
  ]) {
    const c = patch(buf, cam, p);
    assert.ok(
      Math.abs(c[0] - 30) <= 12 && Math.abs(c[1] - 53) <= 12 && Math.abs(c[2] - 80) <= 12,
      `the body midtone ${c} is off the ~30,53,80 target`,
    );
    assert.ok(c[2] > c[1] && c[1] > c[0], `the body is not blue-dominant: ${c}`);
  }
});

test('three consecutive frames around 19 s change smoothly', () => {
  const frames = [19 * FPS - 1, 19 * FPS, 19 * FPS + 1];
  const bufs = frames.map((f) => {
    const b = createBuffer(320, 180);
    renderFrame(b, f);
    return b;
  });
  for (let i = 0; i < bufs.length; i++) {
    const m = meanBrightness(bufs[i]);
    assert.ok(m > 30, `frame ${frames[i]} is too dark (mean ${m.toFixed(1)})`);
  }
  assert.ok(meanDelta(bufs[0], bufs[1]) < 12, 'delta frame->frame+1 too large');
  assert.ok(meanDelta(bufs[1], bufs[2]) < 12, 'delta frame+1->frame+2 too large');
  assert.notDeepEqual(bufs[0].data, bufs[1].data, 'consecutive frames identical');
  assert.notDeepEqual(bufs[1].data, bufs[2].data, 'consecutive frames identical');
});

test('a complete frame including the shutter stays under 2 s', () => {
  const buf = createBuffer(1280, 720);
  const started = performance.now();
  renderFrame(buf, 19 * FPS);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 2000, `a complete frame took ${elapsed.toFixed(1)} ms`);
});

test('the engine-coach gap is closed by a concertina and a coupler bar', () => {
  const t = 1042 / FPS;
  const nx = noseX(t);
  const cx = coachX(t);
  const xa = cx + 10;
  const xb = nx - 20;
  assert.ok(xb > xa, 'the engine-coach gap must be positive at 1042');
  // Geometric: a concertina spans the gap from the floor line to the engine
  // roof, a coupler bar bridges under it, and nothing in the gap rises above
  // the engine roof (no floating roof over open air).
  let top = -Infinity;
  let hasConcertina = false;
  let hasCoupler = false;
  for (const f of trainFaces(t)) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of f.pts) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    const mid = (minX + maxX) / 2;
    if (mid <= xa || mid >= xb) continue; // the cars' own end caps, not the gap
    if (maxY > top) top = maxY;
    if (minY <= 32.95 && maxY >= 35.1) hasConcertina = true;
    const cy = (minY + maxY) / 2;
    if (cy >= 32.4 && cy <= 32.8) hasCoupler = true;
  }
  assert.ok(hasConcertina, 'no concertina spans the engine-coach gap');
  assert.ok(hasCoupler, 'no coupler bar bridges under the concertina');
  assert.ok(top <= 35.25, `the gap top closure is above the engine roof: ${top}`);
  // Rendered: the gap reads dark (closed), not as open bright air.
  const frame = 1042;
  const buf = createBuffer(640, 360);
  renderFrame(buf, frame);
  const cam = cameraAt(frame, 640, 360);
  const gx = (xa + xb) / 2;
  const pr = project(cam, [gx, 34.0, -1.5]);
  if (pr && pr.x >= 2 && pr.x <= 638 && pr.y >= 2 && pr.y <= 358) {
    const c = patch(buf, cam, [gx, 34.0, -1.5]);
    const bright = (c[0] + c[1] + c[2]) / 3;
    assert.ok(bright < 90, `the engine-coach gap reads as open air: ${c}`);
  }
});

test('adjacent bays carry distinct, stable dressing', () => {
  // Unit: the dressing is a pure hash of the seed, and the nine bays of a
  // coach (coach seed * 1000 + bay index) are pairwise distinct and stable.
  for (const coach of [1, 2]) {
    const keys = new Set();
    for (let k = -4; k <= 4; k++) {
      const seed = coach * 1000 + (k + 4);
      const d = bayDressing(seed);
      assert.deepEqual(bayDressing(seed), d, 'dressing is not stable');
      keys.add(JSON.stringify(d));
    }
    assert.equal(keys.size, 9, `coach ${coach} bays do not all differ`);
  }
  // Rendered: two adjacent visible bays at 1136 no longer repeat the same
  // seat along the lower edge.
  const frame = 1136;
  const buf = createBuffer(640, 360);
  renderFrame(buf, frame);
  const cam = cameraAt(frame, 640, 360);
  const cx = coachX(1136 / FPS);
  const visible = [];
  for (let k = -4; k <= 4; k++) {
    if (k === 0) continue;
    const pr = project(cam, [cx + 2 * k, BAY_Y, -HALF_W]);
    if (pr && pr.x >= 2 && pr.x <= 638 && pr.y >= 2 && pr.y <= 358) visible.push(k);
  }
  assert.ok(visible.length >= 2, 'not enough bays in frame at 1136');
  const a = stripColors(buf, cam, cx + 2 * visible[0], BAY_Y - BAY_H / 2 + 0.14, -HALF_W);
  const b = stripColors(buf, cam, cx + 2 * visible[1], BAY_Y - BAY_H / 2 + 0.14, -HALF_W);
  assert.ok(a.length > 0 && b.length > 0, 'the bay strips are off-screen');
  const same =
    a.length === b.length && a.every((c, i) => c[0] === b[i][0] && c[1] === b[i][1] && c[2] === b[i][2]);
  assert.ok(!same, 'adjacent bays repeat identical dressing');
});