// Tests for the warm interior relight in src/cabin-light.js. Unit tests cover
// attachment (a surface and per-point unit normals on the small target set and
// nothing else), spatial falloff (the fine detail fades with distance and the
// coat's cast shadow is darkest under the coat), and the engagement gate that
// holds the treatment back until the lens enters. Three adjacent reduced-size
// renders at 26 s show a lit cabin that changes smoothly, and the two
// timing-critical frames (the lens entering at 25 s and the settled read at
// 29 s) each render in under two seconds. Times are derived from FPS, never
// hardcoded frame numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderFrame, WIDTH, HEIGHT, FPS } from '../src/scene.js';
import { createBuffer } from '../src/buffer.js';
import { coachX } from '../src/timeline.js';
import { cabinFaces } from '../src/cabin.js';
import { relightCabinFace } from '../src/cabin-light.js';

// --- synthetic faces, one per target kind, in coach-local coordinates ---
// A wood +Z wall band: every point on the z = +1.6 plane from the floor to the
// cream line, so classify reads a wooden wall on the coat's side.
function wallFace() {
  return {
    pts: [[0, 33, 1.6], [2, 33, 1.6], [2, 34.92, 1.6], [0, 34.92, 1.6]],
    colour: [122, 86, 54],
    warm: true,
    layer: 1,
  };
}
// A ceiling slab at the cove base, spanning the aisle.
function ceilFace() {
  return {
    pts: [[0, 35.85, -1.25], [2, 35.85, -1.25], [2, 35.85, 1.25], [0, 35.85, 1.25]],
    colour: [214, 205, 188],
    warm: true,
    layer: 1,
  };
}
// The aisle runner, just above the floor.
function runnerFace() {
  return {
    pts: [[0, 33.015, -0.55], [0, 33.015, 0.55], [2, 33.015, 0.55], [2, 33.015, -0.55]],
    colour: [48, 18, 18],
    warm: true,
    layer: 1,
  };
}
// A piece of the burgundy coat cloth by the hook.
function coatFace() {
  return {
    pts: [[1.0, 34.0, 1.4], [1.1, 34.0, 1.4], [1.1, 35.0, 1.4], [1.0, 35.0, 1.4]],
    colour: [104, 30, 42],
    warm: true,
    layer: 4,
  };
}

const sum = (rgb) => rgb[0] + rgb[1] + rgb[2];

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

// Mean brightness (0..255) of a buffer over the RGB channels.
function meanBrightness(buf) {
  let s = 0;
  const n = buf.data.length / 4;
  for (let i = 0; i < buf.data.length; i += 4) {
    s += (buf.data[i] + buf.data[i + 1] + buf.data[i + 2]) / 3;
  }
  return s / n;
}

test('each target face is attached with a surface and per-point unit normals', () => {
  for (const make of [wallFace, ceilFace, runnerFace, coatFace]) {
    const f = make();
    relightCabinFace(f, 0, 26);
    assert.equal(typeof f.surface, 'function', 'no surface was attached');
    assert.ok(Array.isArray(f.normals), 'no normals were attached');
    assert.equal(f.normals.length, f.pts.length, 'normals do not line up with the points');
    for (const nm of f.normals) {
      assert.ok(
        Math.abs(Math.hypot(nm[0], nm[1], nm[2]) - 1) < 1e-9,
        'an attached normal is not a unit vector',
      );
    }
  }
});

test('panes and light-rig faces are left exactly as they were', () => {
  const cx = coachX(26);
  const faces = cabinFaces(26, true);
  let panes = 0;
  let strips = 0;
  for (const f of faces) {
    relightCabinFace(f, cx, 26);
    if (f.layer === 2) {
      panes++;
      assert.equal(f.surface, undefined, 'a pane was given a surface');
      assert.equal(f.normals, undefined, 'a pane was given normals');
    } else if (f.layer === 3) {
      strips++;
      assert.equal(f.surface, undefined, 'a light-rig face was given a surface');
      assert.equal(f.normals, undefined, 'a light-rig face was given normals');
    }
  }
  assert.ok(panes > 0, 'there were no panes to check');
  assert.ok(strips > 0, 'there were no light-rig faces to check');
});

test('a face that already carries a surface or normals keeps them', () => {
  const f = wallFace();
  const marker = () => [7, 8, 9];
  f.surface = marker;
  relightCabinFace(f, 0, 26);
  assert.equal(f.surface, marker, 'the pre-existing surface was replaced');
  assert.equal(f.normals, undefined, 'normals were attached to a face that had a surface');

  const g = wallFace();
  const kept = [[0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]];
  g.normals = kept;
  relightCabinFace(g, 0, 26);
  assert.equal(g.normals, kept, 'the pre-existing normals were replaced');
  assert.equal(g.surface, undefined, 'a surface was attached to a face that had normals');
});

test('the ceiling and coves share one continuous unit normal field', () => {
  const cx = coachX(26);
  const ceiling = [];
  for (const f of cabinFaces(26, true)) {
    relightCabinFace(f, cx, 26);
    if (f.layer !== 1 || !f.normals) continue;
    let minY = Infinity;
    for (const p of f.pts) if (p[1] < minY) minY = p[1];
    if (minY >= 35.85 - 0.36) ceiling.push(f);
  }
  assert.ok(ceiling.length >= 12, 'the ceiling and its coves were not all found');

  // Every attached normal is a unit vector.
  for (const f of ceiling) {
    for (const nm of f.normals) {
      assert.ok(
        Math.abs(Math.hypot(nm[0], nm[1], nm[2]) - 1) < 1e-9,
        'a ceiling normal is not a unit vector',
      );
    }
  }

  // The cove facets are blended per vertex, not one flat normal each: within a
  // cove facet the normals are not all equal, they run from straight down at
  // the cove base to inward horizontal at the wall.
  let coves = 0;
  for (const f of ceiling) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of f.pts) {
      if (p[1] < lo) lo = p[1];
      if (p[1] > hi) hi = p[1];
    }
    if (hi - lo <= 0.01) continue; // a flat ceiling slab
    coves++;
    const n0 = f.normals[0];
    let flat = true;
    for (const nm of f.normals) {
      if (Math.abs(nm[1] - n0[1]) > 1e-9 || Math.abs(nm[2] - n0[2]) > 1e-9) flat = false;
    }
    assert.ok(!flat, 'a cove facet still carries one flat normal');
  }
  assert.ok(coves >= 8, 'the cove facets were not found');

  // The normal is a pure function of the vertex position, so faces that meet at
  // a boundary agree on it there and the gradient has no seam.
  const byPos = new Map();
  for (const f of ceiling) {
    for (let i = 0; i < f.pts.length; i++) {
      const key = f.pts[i][1].toFixed(6) + ':' + f.pts[i][2].toFixed(6);
      const nm = f.normals[i];
      const prev = byPos.get(key);
      if (prev) {
        assert.ok(
          Math.abs(prev[0] - nm[0]) < 1e-9 &&
            Math.abs(prev[1] - nm[1]) < 1e-9 &&
            Math.abs(prev[2] - nm[2]) < 1e-9,
          'ceiling faces disagree on the normal at a shared boundary',
        );
      } else {
        byPos.set(key, nm);
      }
    }
  }
});

test('nothing is attached before the lens enters', () => {
  // Frame 1500 (25 s) is still outside the opening plane. Attaching normals
  // there would route the cabin through the smooth path and bust the budget, so
  // the treatment is held back until the lens enters.
  const f = wallFace();
  relightCabinFace(f, 0, 25);
  assert.equal(f.surface, undefined, 'a face was treated before the lens enters');
  assert.equal(f.normals, undefined, 'normals were attached before the lens enters');
});

test('the fine detail fades out with distance', () => {
  const f = wallFace();
  relightCabinFace(f, 0, 26);
  const rgb = [122, 86, 54];
  const pos = [1.05, 34.5, 1.6];
  const nrm = [0, 0, 1];
  const near = f.surface([...rgb], pos, nrm, 4, null).slice();
  const far = f.surface([...rgb], pos, nrm, 20, null).slice();
  assert.notDeepEqual(near, rgb, 'the near wall was left unchanged');
  assert.deepEqual(far, rgb, 'the far wall was not left alone');
});

test('the coat cast shadow is darkest under the coat and falls off across the wall', () => {
  const f = wallFace();
  relightCabinFace(f, 0, 26);
  const rgb = [200, 200, 200];
  const pos = [0, 0, 1];
  // The surfaces write into one shared scratch, so snapshot each result.
  const under = f.surface([...rgb], [1.05, 34.5, 1.6], pos, 4, null).slice();
  const away = f.surface([...rgb], [3.05, 34.5, 1.6], pos, 4, null).slice();
  // Under the coat the wall carries the cast shadow plus the grain; a metre
  // away it carries only the grain, so it stays the brighter of the two.
  assert.ok(sum(under) < sum(away), 'the cast shadow does not darken the wall under the coat');
});

test('the treatment engages smoothly as the lens enters', () => {
  const rgb = [122, 86, 54];
  const pos = [1.05, 34.5, 1.6];
  const nrm = [0, 0, 1];
  const dev = (out) =>
    Math.abs(out[0] - rgb[0]) + Math.abs(out[1] - rgb[1]) + Math.abs(out[2] - rgb[2]);

  // The lens crosses the opening plane at 25.5 s, which is also where the
  // treatment starts: half a second in it is attached and still fading in, and
  // it only reaches full strength at 26 s.
  const atEnter = wallFace();
  relightCabinFace(atEnter, 0, 25.75);
  assert.ok(atEnter.surface, 'no surface was attached as the lens entered');
  const dEnter = dev(atEnter.surface([...rgb], pos, nrm, 4, null));

  const atFull = wallFace();
  relightCabinFace(atFull, 0, 26.5);
  const dFull = dev(atFull.surface([...rgb], pos, nrm, 4, null));

  assert.ok(dEnter > 0, 'the wall was unchanged as the lens entered');
  assert.ok(dFull > dEnter, 'the fully engaged wall is not stronger than the entering wall');
});

test('three adjacent reduced-size frames at 26 s show a lit cabin that changes smoothly', () => {
  const W = 320;
  const H = 180;
  const t = 26;
  const frames = [
    Math.round((t - 1 / FPS) * FPS),
    Math.round(t * FPS),
    Math.round((t + 1 / FPS) * FPS),
  ];
  const bufs = [];
  for (const f of frames) {
    const b = createBuffer(W, H);
    renderFrame(b, f);
    bufs.push(b);
  }
  // The cabin is lit in every frame.
  for (let i = 0; i < bufs.length; i++) {
    assert.ok(meanBrightness(bufs[i]) > 40, `frame ${frames[i]}: the cabin is not lit`);
  }
  // Adjacent frames change smoothly, and are not byte-identical.
  assert.ok(meanDelta(bufs[0], bufs[1]) < 12, 'the first pair changes too fast');
  assert.ok(meanDelta(bufs[1], bufs[2]) < 12, 'the second pair changes too fast');
  assert.notDeepEqual(bufs[0].data, bufs[1].data, 'the first pair is identical');
});

test('frames 1500 and 1740 each render in under two seconds', () => {
  // The lens enters at 25 s and the cabin is fully read at 29 s; both frames
  // are derived from FPS. Two samples each, the quicker one counts.
  for (const t of [25, 29]) {
    const frame = Math.round(t * FPS);
    let best = Infinity;
    for (let sample = 0; sample < 2; sample++) {
      const buf = createBuffer(WIDTH, HEIGHT);
      const started = performance.now();
      renderFrame(buf, frame);
      const elapsed = performance.now() - started;
      if (elapsed < best) best = elapsed;
    }
    assert.ok(best < 2000, `frame ${frame} took ${best.toFixed(1)} ms`);
  }
});