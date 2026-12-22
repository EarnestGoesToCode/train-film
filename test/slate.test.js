// Tests for T-028: the smooth slate over the cliff and talus rock — shared
// unit vertex normals, integrated rock shading with a real tonal range,
// deterministic detail, depth fade, and stability over adjacent frames.
// No Node imports beyond node:test.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createBuffer, clear } from '../src/buffer.js';
import { drawFaces } from '../src/render3d.js';
import { valleyFaces, valleyShade } from '../src/valley.js';
import { renderFrame, WIDTH, HEIGHT } from '../src/scene.js';
import { cameraAt } from '../src/timeline.js';

// The slate groups, identified by their palette colours.
const ROCK = '100,118,142';
const TALUS_SLAB = '88,104,128';

function slateGroups() {
  const faces = valleyFaces();
  return {
    rock: faces.filter((f) => f.colour.join(',') === ROCK),
    talus: faces.filter((f) => f.colour.join(',') === TALUS_SLAB),
  };
}

test('every slate face carries unit normals and a surface', () => {
  const { rock, talus } = slateGroups();
  assert.ok(rock.length > 200, `only ${rock.length} rock faces`);
  assert.ok(talus.length >= 10, `only ${talus.length} talus faces`);
  for (const f of [...rock, ...talus]) {
    assert.equal(f.normals.length, f.pts.length, 'one normal per point');
    for (const n of f.normals) {
      const l = Math.hypot(n[0], n[1], n[2]);
      assert.ok(Math.abs(l - 1) < 1e-9, 'slate normals must be unit');
    }
    assert.equal(typeof f.surface, 'function', 'slate faces carry a surface');
  }
});

test('shared vertices get one normal across the slate groups', () => {
  const { rock, talus } = slateGroups();
  const byKey = new Map();
  for (const f of [...rock, ...talus]) {
    for (let i = 0; i < f.pts.length; i++) {
      const k = f.pts[i].join('|');
      if (byKey.has(k)) {
        assert.deepEqual(
          byKey.get(k),
          f.normals[i],
          `vertex ${k} got two different normals`,
        );
      } else {
        byKey.set(k, f.normals[i]);
      }
    }
  }
  // The groups are connected meshes, so vertices are genuinely shared and the
  // agreement above is not vacuous.
  const total = [...rock, ...talus].reduce((s, f) => s + f.pts.length, 0);
  assert.ok(byKey.size < total, 'no vertices are shared between faces');
});

test('the rock shading is integrated into the frame with a real range', () => {
  const cam = cameraAt(0, WIDTH, HEIGHT);
  const { rock } = slateGroups();
  const buf = createBuffer(WIDTH, HEIGHT);
  clear(buf, 4, 6, 12);
  const ids = new Uint16Array(WIDTH * HEIGHT);
  const drawn = drawFaces(buf, cam, rock, valleyShade(), ids);
  assert.ok(drawn > 200, `only ${drawn} rock faces drawn`);
  const levels = new Set();
  let minL = Infinity;
  let maxL = -Infinity;
  for (let i = 0; i < ids.length; i++) {
    if (!ids[i]) continue;
    const o = i * 4;
    const lum =
      0.3 * buf.data[o] + 0.6 * buf.data[o + 1] + 0.1 * buf.data[o + 2];
    levels.add(lum.toFixed(1));
    minL = Math.min(minL, lum);
    maxL = Math.max(maxL, lum);
  }
  assert.ok(levels.size >= 14, `the rock reads with only ${levels.size} levels`);
  assert.ok(
    maxL - minL >= 14,
    `the rock spans only ${(maxL - minL).toFixed(1)} levels`,
  );
  // No pure black: the slate keeps a floor under every channel.
  assert.ok(minL > 0, 'the rock falls to pure black');
});

test('the slate detail is deterministic: frame 0 renders the same bytes', () => {
  const a = createBuffer(320, 180);
  const b = createBuffer(320, 180);
  renderFrame(a, 0);
  renderFrame(b, 0);
  assert.deepEqual([...a.data], [...b.data], 'two renders of frame 0 differ');
});

test('fine detail fades with depth and the portal stays undetailed', () => {
  const { rock } = slateGroups();
  const dev = (rgb, out) =>
    Math.max(Math.abs(out[0] - rgb[0]), Math.abs(out[1] - rgb[1]), Math.abs(out[2] - rgb[2]));
  // Sum the deviation from the base colour over a spread of faces, near and
  // far: the near sample must carry more detail than the far one.
  let nearSum = 0;
  let farSum = 0;
  for (let i = 0; i < rock.length; i += 29) {
    const f = rock[i];
    const pos = [0, 1, 2].map(
      (k) => f.pts.reduce((s, p) => s + p[k], 0) / f.pts.length,
    );
    nearSum += dev(f.colour, f.surface(f.colour, pos, f.normals[0], 80, null));
    farSum += dev(f.colour, f.surface(f.colour, pos, f.normals[0], 380, null));
  }
  assert.ok(
    nearSum > farSum,
    `detail does not fade with depth: near ${nearSum.toFixed(1)} vs far ${farSum.toFixed(1)}`,
  );
  // The portal zone: across the flat |z| < 4 face the slate leaves the rock
  // untouched, so the tunnel mouth stays a dark opening.
  const f = rock[0];
  const pos = [0, 1, 2].map(
    (k) => f.pts.reduce((s, p) => s + p[k], 0) / f.pts.length,
  );
  const untouched = f.surface(f.colour, [pos[0], pos[1], 0], f.normals[0], 80, null);
  assert.deepEqual(untouched, f.colour, 'the slate detailed the portal rock');
});

test('three adjacent reduced frames stay consistent', () => {
  const frames = [0, 1, 2].map((f) => {
    const buf = createBuffer(320, 180);
    renderFrame(buf, f);
    return buf.data;
  });
  const meanChange = (a, b) => {
    let sum = 0;
    for (let i = 0; i < a.length; i += 4) {
      sum +=
        Math.abs(a[i] - b[i]) +
        Math.abs(a[i + 1] - b[i + 1]) +
        Math.abs(a[i + 2] - b[i + 2]);
    }
    return sum / (a.length / 4) / 3;
  };
  assert.ok(meanChange(frames[0], frames[1]) < 6, 'frames 0 and 1 change too fast');
  assert.ok(meanChange(frames[1], frames[2]) < 6, 'frames 1 and 2 change too fast');
  let differs = false;
  for (let i = 0; i < frames[0].length; i++) {
    if (frames[0][i] !== frames[1][i]) {
      differs = true;
      break;
    }
  }
  assert.ok(differs, 'frames 0 and 1 are byte-identical');
});

test('a full frame renders in under one second', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  const started = performance.now();
  renderFrame(buf, 0);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 1000, `a frame took ${elapsed.toFixed(1)} ms`);
});