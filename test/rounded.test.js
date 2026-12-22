import test from 'node:test';
import assert from 'node:assert/strict';
import { roundedFace, edgeDist, bevelShade } from '../src/rounded.js';
import { cabinFaces } from '../src/cabin.js';
import { coachSway, swayPoint, swayFace } from '../src/sway.js';

const box = { x: -0.486, cy: 33.92, cz: 0.9, hy: 0.32, hz: 0.35, r: 0.075, colour: [200, 180, 160] };

function shoelace(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p[2] * q[1] - q[2] * p[1];
  }
  return a / 2;
}

test('roundedFace: convex 20-gon at fixed X, wound for a -X normal', () => {
  const f = roundedFace(box);
  const n = f.pts.length;
  assert.equal(n, 20); // 4 corners x (4 chords + shared tangent) = 20 pts
  let minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of f.pts) {
    assert.equal(p[0], box.x);
    minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    minZ = Math.min(minZ, p[2]); maxZ = Math.max(maxZ, p[2]);
  }
  assert.ok(Math.abs(minY - (box.cy - box.hy)) < 1e-9);
  assert.ok(Math.abs(maxY - (box.cy + box.hy)) < 1e-9);
  assert.ok(Math.abs(minZ - (box.cz - box.hz)) < 1e-9);
  assert.ok(Math.abs(maxZ - (box.cz + box.hz)) < 1e-9);
  // Strictly convex with positive turns in (z, y), i.e. an outward -X normal,
  // and no duplicate points, so no degenerate edges or fan triangles.
  const c = [box.x, box.cy, box.cz];
  for (let i = 0; i < n; i++) {
    const a = f.pts[i], b = f.pts[(i + 1) % n], d = f.pts[(i + 2) % n];
    const turn = (b[2] - a[2]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[2] - b[2]);
    assert.ok(turn > 0, 'convex, -X winding');
    assert.ok(Math.hypot(b[1] - a[1], b[2] - a[2]) > 1e-6, 'no duplicate point');
    const area = Math.abs((a[2] - c[2]) * (b[1] - c[1]) - (a[1] - c[1]) * (b[2] - c[2])) / 2;
    assert.ok(area > 1e-6, 'fan triangle is not degenerate');
  }
  const exact = 4 * box.hy * box.hz - (4 - Math.PI) * box.r * box.r;
  const area = shoelace(f.pts);
  assert.ok(area > 0.99 * exact && area <= exact + 1e-9, `area ${area}`);
  // Unit normals, all [-1, 0, 0].
  assert.equal(f.normals.length, n);
  for (const nm of f.normals) {
    assert.deepEqual(nm, [-1, 0, 0]);
    assert.ok(Math.abs(Math.hypot(nm[0], nm[1], nm[2]) - 1) < 1e-12);
  }
  // Options: fewer segments, clamped radius, pass-through fields.
  assert.equal(roundedFace({ ...box, seg: 2 }).pts.length, 12);
  const g = roundedFace({ ...box, r: 1 }); // clamped to min(hy,hz)=0.32 (stadium)
  assert.ok(g.pts.length >= 12 && g.pts.length <= 20);
  for (const p of g.pts) assert.ok(Number.isFinite(p[1]) && Number.isFinite(p[2]));
  assert.equal(f.colour, box.colour);
  assert.equal(typeof f.surface, 'function');
  assert.equal(roundedFace({ ...box, bevel: false }).surface, undefined);
});

test('bevelShade: soft highlight and dark seam within 0.025 m of the edge', () => {
  const o = { cy: box.cy, cz: box.cz, hy: box.hy, hz: box.hz, r: box.r, w: 0.025 };
  const base = box.colour;
  // Centre is hy from the boundary and far outside the bevel width: untouched.
  assert.ok(Math.abs(edgeDist(box.cy, box.cz, o) + box.hy) < 1e-9);
  assert.deepEqual(bevelShade(base, [box.x, box.cy, box.cz], o), base);
  assert.deepEqual(bevelShade(base, [box.x, box.cy + box.hy - 0.03, box.cz], o), base);
  // Right at the boundary: the narrow dark seam.
  const seam = bevelShade(base, [box.x, box.cy + box.hy - 0.002, box.cz], o);
  assert.ok(seam[0] < base[0] && seam[1] < base[1] && seam[2] < base[2], 'dark seam');
  // A little further in: the warm bevel highlight.
  const hi = bevelShade(base, [box.x, box.cy + box.hy - 0.008, box.cz], o);
  assert.ok(hi[0] > base[0] && hi[1] > base[1], 'bevel highlight');
  // The face's surface callback agrees.
  const f = roundedFace({ ...box, colour: base });
  const s = f.surface(base, [box.x, box.cy + box.hy - 0.008, box.cz]);
  assert.ok(Array.isArray(s) && s.every(Number.isFinite));
  assert.ok(s[0] > base[0]);
});

test('cabin seats use the rounded faces at t = 29, 29+1/60, 29+2/60', () => {
  const times = [29, 29 + 1 / 60, 29 + 2 / 60];
  let count = null;
  for (const t of times) {
    const faces = cabinFaces(t);
    assert.ok(faces.length < 900, `face budget: ${faces.length}`);
    if (count !== null) assert.equal(faces.length, count, 'stable across adjacent frames');
    count = faces.length;
    let rounded = 0, shaded = 0;
    for (const f of faces) {
      for (const p of f.pts) for (const v of p) assert.ok(Number.isFinite(v), 'finite pts');
      if (!f.rounded) continue;
      rounded++;
      assert.equal(f.normals.length, f.pts.length, 'normals line up with pts');
      for (const n of f.normals) assert.deepEqual(n, [-1, 0, 0]);
      if (!f.surface) continue;
      shaded++;
      // Sample the callback inside the shape: brighter than its own colour.
      let maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of f.pts) { maxY = Math.max(maxY, p[1]); minZ = Math.min(minZ, p[2]); maxZ = Math.max(maxZ, p[2]); }
      const s = f.surface(f.colour, [f.pts[0][0], maxY - 0.008, (minZ + maxZ) / 2]);
      assert.ok(s.every(Number.isFinite) && s.every((v) => v >= 0), 'shades cleanly');
      assert.ok(s.some((v, i) => v > f.colour[i] + 1e-9), 'bevel brightens');
    }
    assert.ok(rounded >= 96, `rounded faces at t=${t}: ${rounded}`);
    assert.ok(shaded >= 84 && shaded < rounded, `shaded faces at t=${t}: ${shaded}`);
  }
});

test('the bevel highlight sticks to the shape under sway', () => {
  const f = roundedFace(box);
  // A time with real roll and lift, so the inverse transform is exercised.
  const s = coachSway(0, 29.25);
  assert.ok(Math.abs(s.sin) > 1e-3 && Math.abs(s.lift) > 1e-3, 'sway is non-trivial');
  // A local point near the top edge, inside the 0.025 m bevel band.
  const local = [box.x, box.cy + box.hy - 0.008, box.cz];
  const before = f.surface(f.colour, local);
  const world = swayPoint(local, s);
  assert.ok(Math.hypot(world[1] - local[1], world[2] - local[2]) > 1e-3, 'sway moves the point');
  // The swayed face hands the callback a world position; its surface wraps it
  // back to local, so the shading is identical to the un-swayed one.
  const after = swayFace(f, s).surface(f.colour, world);
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(before[i] - after[i]) < 1e-9, 'highlight follows the sway');
  }
  // Sanity: without the wrap the raw callback on the world point would read a
  // different (wrong) distance to the edge.
  const raw = f.surface(f.colour, world);
  assert.ok(raw.some((v, i) => Math.abs(v - before[i]) > 1e-9), 'wrap is load-bearing');
});