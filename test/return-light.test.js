// Tests for T-030: the return wall is one integrated surface. Every quad of
// the wall carries the same unit normals and the same continuous per-pixel
// surface, the colour runs through the old rock/snow dividing edge without a
// step, each region varies meaningfully, and the wall is stable across three
// adjacent opening camera positions inside the frame budget.
// No Node imports beyond node:test.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createBuffer } from '../src/buffer.js';
import { renderFrame, WIDTH, HEIGHT } from '../src/scene.js';
import { valleyFaces } from '../src/valley.js';

// The return wall: the four-point faces lying flat in the z = -55 plane with
// x in -350..0 and above the valley floor. The rock quads are grounded at
// y = 0; the snow quads are not.
const Z_END = -55;

function returnWall() {
  const rock = [];
  const snow = [];
  for (const f of valleyFaces()) {
    if (f.pts.length !== 4) continue;
    let flat = true;
    for (const [x, y, z] of f.pts) {
      if (z !== Z_END || x < -350 || x > 0 || y < 0 || y > 110) {
        flat = false;
        break;
      }
    }
    if (!flat) continue;
    (f.pts.some(([, y]) => y === 0) ? rock : snow).push(f);
  }
  return { rock, snow };
}

test('the return wall is one integrated surface with unit normals', () => {
  const { rock, snow } = returnWall();
  assert.ok(rock.length >= 60, `only ${rock.length} rock quads`);
  assert.equal(rock.length, snow.length, 'rock and snow quads do not pair up');
  const first = rock[0].surface;
  assert.ok(typeof first === 'function', 'the wall carries no surface');
  for (const f of [...rock, ...snow]) {
    assert.equal(f.normals.length, f.pts.length, 'one normal per point');
    for (const n of f.normals) {
      assert.ok(n.every(Number.isFinite), 'a normal is not finite');
      const l = Math.hypot(n[0], n[1], n[2]);
      assert.ok(Math.abs(l - 1) < 1e-9, 'a normal is not unit');
      assert.deepEqual(n, [0, 0, -1], 'the wall normal must point -Z');
    }
    assert.equal(f.surface, first, 'a quad carries a different surface');
    assert.equal(f.depthTest, undefined, 'the wall must not add a depthTest');
  }
});

test('the colour runs continuously across the old dividing edge', () => {
  const { rock, snow } = returnWall();
  // The two quads enter the surface with different colours; if the surface
  // leaked its shaded input, the old dividing edge would show a step.
  assert.notDeepEqual(rock[0].colour, snow[0].colour);
  const nrm = [0, 0, -1];
  let worst = 0;
  for (let i = 0; i < rock.length; i += 7) {
    const r = rock[i];
    const s = snow[i];
    // The shared edge runs from [xa, snowA] to [xb, snowB]. At the edge
    // midpoint both quads see the same world point: their surfaces must give
    // the very same colour, whatever the quad's own colour was.
    const mx = (r.pts[0][0] + r.pts[1][0]) / 2;
    const my = (r.pts[2][1] + r.pts[3][1]) / 2;
    const p = [mx, my, Z_END];
    const fromRock = r.surface(r.colour, p, nrm, 220, null);
    const fromSnow = s.surface(s.colour, p, nrm, 220, null);
    assert.deepEqual(fromRock, fromSnow, 'the surface depends on the quad');
    // And the surface is smooth across the edge: 0.3 m on either side may
    // differ only by the surface's own gentle gradient, never a step.
    const below = r.surface(r.colour, [mx, my - 0.3, Z_END], nrm, 220, null);
    const above = s.surface(s.colour, [mx, my + 0.3, Z_END], nrm, 220, null);
    for (let k = 0; k < 3; k++) {
      assert.ok(Number.isFinite(below[k]) && Number.isFinite(above[k]));
      worst = Math.max(worst, Math.abs(below[k] - above[k]));
    }
  }
  assert.ok(worst < 8, `the dividing edge shows a step of ${worst.toFixed(2)}`);
});

test('each region of the wall varies meaningfully', () => {
  const { rock, snow } = returnWall();
  // Rock samples sit low in the rock quad, snow samples high in the snow
  // quad, both at a mid-wall depth so the detail is near its full strength.
  const rockCols = [];
  const snowCols = [];
  for (let i = 0; i < rock.length; i++) {
    const r = rock[i];
    const mx = (r.pts[0][0] + r.pts[1][0]) / 2;
    rockCols.push(r.surface(r.colour, [mx, 0.12 * r.pts[2][1], Z_END], [0, 0, -1], 170, null));
    const s = snow[i];
    const smx = (s.pts[0][0] + s.pts[1][0]) / 2;
    snowCols.push(s.surface(s.colour, [smx, 0.9 * s.pts[2][1], Z_END], [0, 0, -1], 170, null));
  }
  const span = (cols) => {
    const out = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const c of cols) {
        lo = Math.min(lo, c[k]);
        hi = Math.max(hi, c[k]);
      }
      out[k] = hi - lo;
    }
    return out;
  };
  const lum = (c) => 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2];
  const mean = (cols) => cols.reduce((s, c) => s + lum(c), 0) / cols.length;
  const rs = span(rockCols);
  const ss = span(snowCols);
  for (let k = 0; k < 3; k++) {
    assert.ok(rs[k] >= 5, `the rock region spans only ${rs[k].toFixed(2)} in channel ${k}`);
    assert.ok(ss[k] >= 5, `the snow region spans only ${ss[k].toFixed(2)} in channel ${k}`);
  }
  assert.ok(mean(rockCols) < mean(snowCols), 'the rock region does not read darker than the snow');
});

test('the wall is stable across three adjacent camera positions', () => {
  const W = 320;
  const H = 180;
  const frames = [0, 1, 2].map((f) => {
    const buf = createBuffer(W, H);
    renderFrame(buf, f);
    return buf.data;
  });
  // The opening frame's wall occupies the left third of the screen; at this
  // reduced width that is columns 0..85.
  const meanChange = (a, b, x1) => {
    let sum = 0;
    let n = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < x1; x++) {
        const i = (y * W + x) * 4;
        sum +=
          Math.abs(a[i] - b[i]) +
          Math.abs(a[i + 1] - b[i + 1]) +
          Math.abs(a[i + 2] - b[i + 2]);
        n += 3;
      }
    }
    return sum / n;
  };
  assert.ok(meanChange(frames[0], frames[1], W) < 6, 'frames 0 and 1 change too fast');
  assert.ok(meanChange(frames[1], frames[2], W) < 6, 'frames 1 and 2 change too fast');
  assert.ok(meanChange(frames[0], frames[1], 85) < 6, 'the wall region changes too fast');
  assert.ok(meanChange(frames[1], frames[2], 85) < 6, 'the wall region changes too fast');
  let differs = false;
  for (let i = 0; i < frames[0].length; i++) {
    if (frames[0][i] !== frames[1][i]) {
      differs = true;
      break;
    }
  }
  assert.ok(differs, 'frames 0 and 1 are byte-identical');
});

test('frame 0 with the new wall renders in under one second', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  const started = performance.now();
  renderFrame(buf, 0);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 1000, `a frame took ${elapsed.toFixed(1)} ms`);
});