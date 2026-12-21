// Tests for T-005: the trestle bridge. Geometry extents, the clear opening at
// coachX(22), the near-truss occlusion and its motion across three consecutive
// frames near 11 s, the cached meshes, and the frame budget. Times come from
// FPS and the timeline, never from hardcoded frame numbers where it matters.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BRIDGE,
  bridgeFarFaces,
  bridgeNearFaces,
  bridgeShade,
  drawPierShadows,
} from '../src/bridge.js';
import { cameraAt, coachX } from '../src/timeline.js';
import { project } from '../src/camera.js';
import { createBuffer } from '../src/buffer.js';
import { renderFrame, renderLayers, WIDTH, HEIGHT } from '../src/scene.js';
import { FPS } from '../src/film.js';

const EPS = 1e-6;
const near = (a, b, eps = EPS) => Math.abs(a - b) <= eps;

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

// Bounds of every point of a face list.
function bounds(faces) {
  const b = {
    x0: Infinity, x1: -Infinity,
    y0: Infinity, y1: -Infinity,
    z0: Infinity, z1: -Infinity,
  };
  for (const f of faces) {
    for (const p of f.pts) {
      b.x0 = Math.min(b.x0, p[0]); b.x1 = Math.max(b.x1, p[0]);
      b.y0 = Math.min(b.y0, p[1]); b.y1 = Math.max(b.y1, p[1]);
      b.z0 = Math.min(b.z0, p[2]); b.z1 = Math.max(b.z1, p[2]);
    }
  }
  return b;
}

// --- geometry extent ---

test('the deck carries the railway from x=0 to x=408 with its top at y=31.65', () => {
  const faces = bridgeFarFaces();
  // Deck tops: every point at deckTop, split into spans of at most 6 m.
  const tops = faces.filter((f) => f.pts.every((p) => near(p[1], BRIDGE.deckTop)));
  assert.ok(tops.length >= 68, `only ${tops.length} deck-top faces`);
  let x0 = Infinity;
  let x1 = -Infinity;
  for (const f of tops) {
    for (const p of f.pts) {
      x0 = Math.min(x0, p[0]);
      x1 = Math.max(x1, p[0]);
    }
    const xs = f.pts.map((p) => p[0]);
    assert.ok(
      Math.max(...xs) - Math.min(...xs) <= 6 + EPS,
      `a deck-top face spans more than 6 m`,
    );
  }
  assert.ok(near(x0, 0), `deck starts at x=${x0}`);
  assert.ok(near(x1, 408), `deck ends at x=${x1}`);
});

test('the rails sit at z=+-0.75 with their tops at y=32', () => {
  const tops = bridgeFarFaces().filter((f) =>
    f.pts.every((p) => near(p[1], BRIDGE.railTop)),
  );
  assert.ok(tops.length >= 2 * 68, `only ${tops.length} rail-top faces`);
  const zs = new Set();
  for (const f of tops) {
    const zc = f.pts.reduce((s, p) => s + p[2], 0) / f.pts.length;
    zs.add(Math.round(zc * 100) / 100);
    assert.ok(
      near(Math.abs(zc), BRIDGE.railZ, 0.02),
      `a rail top is centred at z=${zc}`,
    );
  }
  assert.equal(zs.size, 2, `rail tops are not a twin pair: ${[...zs]}`);
});

test('longitudinal steel comes in spans of at most 6 m', () => {
  // A face at constant z with a small height is a longitudinal side (deck,
  // rail, shoulder, chord or girder); a horizontal face is a top. Both must
  // respect the 6 m span. Slanted truss members are taller and exempt.
  for (const f of bridgeFarFaces().concat(bridgeNearFaces())) {
    const ys = f.pts.map((p) => p[1]);
    const zs = f.pts.map((p) => p[2]);
    const xs = f.pts.map((p) => p[0]);
    const yExt = Math.max(...ys) - Math.min(...ys);
    const zExt = Math.max(...zs) - Math.min(...zs);
    const xExt = Math.max(...xs) - Math.min(...xs);
    if (zExt < EPS && yExt <= 0.6) {
      assert.ok(xExt <= 6 + EPS, `a ${xExt} m side face at constant z`);
    }
    if (yExt < EPS) {
      assert.ok(xExt <= 6 + EPS, `a ${xExt} m horizontal face`);
    }
  }
});

test('the near truss runs 0..168 and only the far truss continues to x=408', () => {
  const nb = bounds(bridgeNearFaces());
  // The chords, uprights and diagonals stop at 168; the rivet plates at the
  // end joints overhang by at most their half width.
  assert.ok(nb.x1 <= BRIDGE.trussBothEnd + 0.3, `near truss reaches x=${nb.x1}`);
  assert.ok(nb.x0 >= -0.3, `near truss starts at x=${nb.x0}`);
  assert.ok(nb.y0 >= BRIDGE.trussY0 - 0.25, `near truss starts at y=${nb.y0}`);
  assert.ok(nb.y1 <= BRIDGE.trussY1 + 0.25, `near truss tops at y=${nb.y1}`);
  assert.ok(nb.y1 > BRIDGE.trussY1, 'the near truss has no top chord');
  // The truss band is the two planes at z = +-2.6.
  assert.ok(nb.z0 >= -(BRIDGE.trussZ + 0.15) && nb.z1 <= -(BRIDGE.trussZ - 0.15));

  const farTruss = bridgeFarFaces().filter((f) =>
    f.pts.every((p) => p[2] >= BRIDGE.trussZ - 0.14 && p[2] <= BRIDGE.trussZ + 0.14),
  );
  const fb = bounds(farTruss);
  assert.ok(farTruss.length > 0, 'no far truss');
  assert.ok(near(fb.x1, 408, 0.3), `far truss ends at x=${fb.x1}`);
  assert.ok(fb.y0 >= BRIDGE.trussY0 - 0.25, `far truss starts at y=${fb.y0}`);
  assert.ok(fb.y1 > BRIDGE.trussY1 && fb.y1 <= BRIDGE.trussY1 + 0.25);
});

test('the piers rise from the ice every 24 m on wider masonry footings', () => {
  const faces = bridgeFarFaces();
  // Footing bottoms: every point at y=0, one pair per pier station.
  const feet = faces.filter((f) => f.pts.every((p) => near(p[1], 0)));
  assert.ok(feet.length >= 2 * 17, `only ${feet.length} faces on y=0`);
  const stations = new Set();
  for (const f of feet) {
    const xs = f.pts.map((p) => p[0]);
    const xc = (Math.min(...xs) + Math.max(...xs)) / 2;
    assert.ok(near(xc % BRIDGE.pierSpacing, 0, 1e-6), `a footing sits at x=${xc}`);
    const zs = f.pts.map((p) => p[2]);
    // The footing is wider than the 0.9 m leg it carries.
    assert.ok(Math.max(...zs) - Math.min(...zs) >= 1.8, 'footing too narrow');
    stations.add(Math.round(xc));
  }
  assert.ok(stations.size >= 17, `only ${stations.size} pier stations`);
  // The legs taper inwards: a leg side face carries points at the ice end and
  // at the deck end; the ice end must splay wider than the deck end.
  let tapered = false;
  for (const f of faces) {
    let lowMax = 0;
    let highMax = 0;
    let hasLow = false;
    let hasHigh = false;
    for (const p of f.pts) {
      if (p[1] < 1) {
        hasLow = true;
        lowMax = Math.max(lowMax, Math.abs(p[2]));
      }
      if (p[1] > 30) {
        hasHigh = true;
        highMax = Math.max(highMax, Math.abs(p[2]));
      }
    }
    if (hasLow && hasHigh && lowMax > highMax + 0.3) tapered = true;
  }
  assert.ok(tapered, 'the pier legs do not taper inwards');
});

// --- the clear opening ---

test('the window approach at coachX(22) is clear of all bridge geometry', () => {
  const cx = coachX(22);
  assert.equal(cx, 288);
  // The carriage volume and the corridor the lens flies through to reach the
  // opening at [cx, 34.4, -1.6].
  const inCarriage = (p) =>
    p[0] >= cx - 10 && p[0] <= cx + 10 &&
    p[1] >= 33 && p[1] <= 35.85 &&
    p[2] >= -1.6 && p[2] <= 1.6;
  const inApproach = (p) =>
    Math.abs(p[0] - cx) <= 1.5 &&
    p[1] >= 33.5 && p[1] <= 35.5 &&
    p[2] >= -12 && p[2] <= -1.6;
  for (const f of bridgeFarFaces().concat(bridgeNearFaces())) {
    for (const p of f.pts) {
      assert.ok(!inCarriage(p), `bridge point ${p} goes through the carriage`);
      assert.ok(!inApproach(p), `bridge point ${p} blocks the window approach`);
    }
  }
});

// --- near-truss occlusion at 11 s ---

test('at 11 s a near-truss diagonal stands between the camera and the train', () => {
  const cam = cameraAt(11 * FPS);
  const cx = coachX(11);
  // The first coach's screen extent on its -Z wall.
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of [
    [cx - 10, 33, -1.6], [cx + 10, 33, -1.6],
    [cx - 10, 35.85, -1.6], [cx + 10, 35.85, -1.6],
  ]) {
    const q = project(cam, p);
    assert.ok(q, 'the coach projects in front of the lens');
    x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x);
    y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
  }
  // Walk the near-truss diagonals: one of them must project inside the coach
  // and, extended along its own sight line to the wall plane, land on the wall
  // nearer than the truss — a real occlusion, not a coincidence of angles.
  let found = false;
  for (let k = 0; k * BRIDGE.bay < BRIDGE.trussBothEnd; k++) {
    const m = [k * BRIDGE.bay + BRIDGE.bay / 2, (BRIDGE.trussY0 + BRIDGE.trussY1) / 2, -BRIDGE.trussZ];
    const mp = project(cam, m);
    if (!mp) continue;
    if (mp.x < x0 || mp.x > x1 || mp.y < y0 || mp.y > y1) continue;
    // Extend camera -> m until it crosses the wall plane z = -1.6.
    const d = [m[0] - cam.pos[0], m[1] - cam.pos[1], m[2] - cam.pos[2]];
    const s = (-1.6 - cam.pos[2]) / d[2];
    if (s <= 1) continue; // the truss is not in front of the wall
    const q = [cam.pos[0] + d[0] * s, cam.pos[1] + d[1] * s, -1.6];
    const onWall = q[0] >= cx - 10 && q[0] <= cx + 10 && q[1] >= 33 && q[1] <= 35.85;
    const qp = project(cam, q);
    if (onWall && qp && qp.depth > mp.depth) {
      found = true;
      break;
    }
  }
  assert.ok(found, 'no near-truss diagonal occludes the train at 11 s');
});

test('three consecutive frames near 11 s move smoothly and are not identical', () => {
  const f0 = Math.round(11 * FPS) - 1;
  const bufs = [];
  for (const f of [f0, f0 + 1, f0 + 2]) {
    const b = createBuffer(WIDTH, HEIGHT);
    renderFrame(b, f);
    bufs.push(b);
  }
  assert.ok(meanDelta(bufs[0], bufs[1]) < 15, `delta ${f0}->${f0 + 1} too large`);
  assert.ok(meanDelta(bufs[1], bufs[2]) < 15, `delta ${f0 + 1}->${f0 + 2} too large`);
  assert.notDeepEqual(bufs[0].data, bufs[1].data, `${f0} and ${f0 + 1} identical`);
  assert.notDeepEqual(bufs[1].data, bufs[2].data, `${f0 + 1} and ${f0 + 2} identical`);
});

// --- caching and cost ---

test('the bridge meshes and shade are built once and cached', () => {
  const far = bridgeFarFaces();
  const nearF = bridgeNearFaces();
  const shade = bridgeShade();
  assert.equal(bridgeFarFaces(), far, 'the far mesh is rebuilt');
  assert.equal(bridgeNearFaces(), nearF, 'the near mesh is rebuilt');
  assert.equal(bridgeShade(), shade, 'the shade is rebuilt');
  assert.ok(far.length > 1000 && nearF.length > 100, 'the meshes look empty');
});

test('a full frame with the bridge renders in under 1 s', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  const started = performance.now();
  renderFrame(buf, Math.round(11 * FPS));
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 1000, `a frame took ${elapsed.toFixed(1)} ms`);
});

test('models:false still omits the bridge', () => {
  const on = createBuffer(WIDTH, HEIGHT);
  const off = createBuffer(WIDTH, HEIGHT);
  renderFrame(on, Math.round(11 * FPS));
  renderLayers(off, Math.round(11 * FPS), { models: false });
  let differs = false;
  for (let i = 0; i < on.data.length; i++) {
    if (on.data[i] !== off.data[i]) {
      differs = true;
      break;
    }
  }
  assert.ok(differs, 'models:false made no difference to the frame');
});

// --- contact shadows ---

test('the pier contact shadows darken the ice in soft blobs', () => {
  const cam = cameraAt(0);
  const buf = createBuffer(WIDTH, HEIGHT);
  for (let i = 0; i < buf.data.length; i += 4) {
    buf.data[i] = 140;
    buf.data[i + 1] = 150;
    buf.data[i + 2] = 170;
    buf.data[i + 3] = 255;
  }
  drawPierShadows(buf, cam);
  // Find the darkest pixel and walk a profile through it: the centre must be
  // the darkest and the darkening must fade outwards, not ring.
  let best = Infinity;
  let bx = 0;
  let by = 0;
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const v = buf.data[(y * WIDTH + x) * 4];
      if (v < best) {
        best = v;
        bx = x;
        by = y;
      }
    }
  }
  assert.ok(best < 120, `the shadows barely darken the ice (darkest ${best})`);
  const centre = buf.data[(by * WIDTH + bx) * 4];
  // Both shoulders of the blob, 40 px either side, must be lighter than the
  // centre: the darkening fades outwards instead of ringing.
  const left = buf.data[(by * WIDTH + Math.max(0, bx - 40)) * 4];
  const right = buf.data[(by * WIDTH + Math.min(WIDTH - 1, bx + 40)) * 4];
  assert.ok(left > centre && right > centre, 'the shadow is not darkest at its centre');
  // The ice away from any bent stays untouched.
  assert.equal(buf.data[(60 * WIDTH + 60) * 4], 140, 'a far corner pixel changed');
});