// Tests for the fabric material shading: highlights, occlusion, channel
// contrast, determinism, depth fade, and its actual use on the cabin seats.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fabricShade } from '../src/fabric.js';
import { roundedFace } from '../src/rounded.js';
import { cabinFaces } from '../src/cabin.js';

const TEAL = [38, 107, 182]; // the inset panel colour
const BRASS = [196, 152, 74];
const IVORY = [238, 228, 206];

test('panel: five pillowy channels give a light-to-shade gap of at least 18 on green', () => {
  // Channel crowns at z = 0, 0.14, ...; seams at z = +-0.07, +-0.21.
  const crown = fabricShade(TEAL, 0, 0, 0.32, 0.35, 8, 'panel');
  const seam = fabricShade(TEAL, 0, 0.07, 0.32, 0.35, 8, 'panel');
  assert.ok(crown[1] - seam[1] >= 18, `green gap was ${crown[1] - seam[1]}`);
  // Every channel crown is bright and every seam dark.
  for (const zc of [-0.28, -0.14, 0, 0.14, 0.28]) {
    assert.ok(fabricShade(TEAL, 0, zc, 0.32, 0.35, 8, 'panel')[1] > TEAL[1]);
  }
  for (const zs of [-0.21, -0.07, 0.07, 0.21]) {
    assert.ok(fabricShade(TEAL, 0, zs, 0.32, 0.35, 8, 'panel')[1] < TEAL[1]);
  }
});

test('panel: gentle top-light and soft contact shadows', () => {
  // Top-light: the upper half is lit, the lower half shaded.
  const hi = fabricShade(TEAL, 0.16, 0, 0.32, 0.35, 8, 'panel');
  const lo = fabricShade(TEAL, -0.16, 0, 0.32, 0.35, 8, 'panel');
  assert.ok(hi[1] > lo[1], 'top-light missing');
  // Contact shadow in the last 0.04 m around the edge.
  const edge = fabricShade(TEAL, 0.2, 0.345, 0.32, 0.35, 8, 'panel');
  const inner = fabricShade(TEAL, 0.2, 0.3, 0.32, 0.35, 8, 'panel');
  assert.ok(edge[1] < inner[1], 'edge contact shadow missing');
  // A dark soft shadow under the grab bar, hugging the top edge.
  const underBar = fabricShade(TEAL, 0.31, 0, 0.32, 0.35, 8, 'panel');
  const mid = fabricShade(TEAL, 0.1, 0, 0.32, 0.35, 8, 'panel');
  assert.ok(underBar[1] < mid[1], 'grab-bar shadow missing');
  // A soft shadow on the panel just above the pocket.
  const above = fabricShade(TEAL, -0.11, 0, 0.32, 0.35, 8, 'panel');
  const clear = fabricShade(TEAL, 0.05, 0, 0.32, 0.35, 8, 'panel');
  assert.ok(above[1] < clear[1], 'pocket shadow missing');
});

test('panel: textile grain stays within +-3 and fades with depth', () => {
  // A point away from the channel structure so only the grain moves.
  const y = 0.037;
  const z = 0.013;
  const far = fabricShade(TEAL, y, z, 0.32, 0.35, 1e6, 'panel');
  assert.ok(Math.abs(fabricShade(TEAL, y, z, 0.32, 0.35, 1, 'panel')[1] - far[1]) > 0.3,
    'grain is invisible near the camera');
  for (const d of [1, 5, 20, 60]) {
    const dev = Math.abs(fabricShade(TEAL, y, z, 0.32, 0.35, d, 'panel')[1] - far[1]);
    assert.ok(dev <= 3 / (1 + 0.12 * d) + 0.01, `grain too loud at depth ${d}: ${dev}`);
  }
});

test('brass: polished gradient with a thin bright upper glint', () => {
  const base = fabricShade(BRASS, 0, 0, 0.03, 0.35, 8, 'brass');
  const bottom = fabricShade(BRASS, -0.029, 0, 0.03, 0.35, 8, 'brass');
  const glint = fabricShade(BRASS, 0.0216, 0, 0.03, 0.35, 8, 'brass');
  assert.ok(base[1] > BRASS[1] * 0.95, 'rich gold centre missing');
  assert.ok(bottom[1] < base[1], 'darker base missing');
  assert.ok(glint[1] > base[1], 'upper glint missing');
  // The glint is thin: it falls off quickly away from the top.
  const off = fabricShade(BRASS, -0.006, 0, 0.03, 0.35, 8, 'brass');
  assert.ok(glint[1] - off[1] > 20, 'glint is not thin');
});

test('ivory: slight soft folds, bounded', () => {
  let lo = 255;
  let hi = 0;
  for (let z = -0.24; z <= 0.24; z += 0.004) {
    const v = fabricShade(IVORY, 0, z, 0.09, 0.3, 8, 'ivory')[1];
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  assert.ok(hi - lo > 1, 'no folds on the ivory cover');
  assert.ok(hi - lo < 20, 'folds too strong');
});

test('fabricShade is deterministic and does not mutate its input', () => {
  const a = fabricShade(TEAL, 0.05, -0.11, 0.32, 0.35, 8, 'panel');
  const b = fabricShade(TEAL, 0.05, -0.11, 0.32, 0.35, 8, 'panel');
  assert.deepEqual(a, b);
  const src = [38, 107, 182];
  fabricShade(src, 0.05, -0.11, 0.32, 0.35, 8, 'panel');
  assert.deepEqual(src, [38, 107, 182]);
  for (const v of a) assert.ok(v >= 0 && v <= 255);
});

test('roundedFace wires the material without losing the bevel highlight', () => {
  const box = { x: 1, cy: 33.92, cz: 0, hy: 0.32, hz: 0.35, r: 0.075, colour: TEAL };
  const plain = roundedFace(box);
  const tagged = roundedFace({ ...box, material: 'panel' });
  assert.equal(tagged.material, 'panel');
  assert.equal(typeof tagged.surface, 'function');
  // Both keep the bevel edge highlight near the top edge.
  const edge = [box.x, box.cy + box.hy - 0.008, box.cz];
  assert.ok(plain.surface(TEAL, edge)[1] > TEAL[1]);
  assert.ok(tagged.surface(TEAL, edge)[1] > TEAL[1]);
  // The tagged face sculpts the channels: crown brighter than seam.
  const crown = tagged.surface(TEAL, [box.x, box.cy, box.cz]);
  const seam = tagged.surface(TEAL, [box.x, box.cy, box.cz + 0.07]);
  assert.ok(crown[1] - seam[1] >= 18);
  // An untagged face is unchanged: no fabric effect.
  assert.deepEqual(
    plain.surface(TEAL, [box.x, box.cy, box.cz + 0.07]),
    plain.surface(TEAL, [box.x, box.cy, box.cz + 0.07]),
  );
  const untaggedCrown = plain.surface(TEAL, [box.x, box.cy, box.cz]);
  assert.ok(untaggedCrown[1] === TEAL[1], 'unmaterialled face gained fabric shading');
});

test('cabinFaces at t=29, 29+1/60, 29+2/60 carry the tagged fabric faces', () => {
  for (const t of [29, 29 + 1 / 60, 29 + 2 / 60]) {
    const faces = cabinFaces(t, true);
    const panel = faces.filter((f) => f.material === 'panel');
    const brass = faces.filter((f) => f.material === 'brass');
    const ivory = faces.filter((f) => f.material === 'ivory');
    assert.ok(panel.length >= 1, `teal panel at t=${t}`);
    assert.ok(brass.length >= 1, `brass bar at t=${t}`);
    assert.ok(ivory.length >= 1, `ivory cover at t=${t}`);
    assert.equal(panel.length, brass.length, 'one bar per panel');
    // The panel's surface, in world coordinates, keeps the channel contrast.
    const f = panel[0];
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of f.pts) {
      minY = Math.min(minY, p[1]);
      maxY = Math.max(maxY, p[1]);
      minZ = Math.min(minZ, p[2]);
      maxZ = Math.max(maxZ, p[2]);
    }
    const cy = (minY + maxY) / 2;
    const cz = (minZ + maxZ) / 2;
    const x = f.pts[0][0];
    const crown = f.surface(f.colour, [x, cy, cz], [-1, 0, 0], 8);
    const seam = f.surface(f.colour, [x, cy, cz + 0.07], [-1, 0, 0], 8);
    assert.ok(crown[1] - seam[1] >= 18, `channel contrast at t=${t}`);
    // The brass bar shows its glint and dark base through the surface.
    const bar = brass[0];
    const top = bar.surface(bar.colour, [bar.pts[0][0], 34.31, cz], [-1, 0, 0], 8);
    const foot = bar.surface(bar.colour, [bar.pts[0][0], 34.28, cz], [-1, 0, 0], 8);
    assert.ok(top[1] > foot[1], `brass glint at t=${t}`);
  }
});