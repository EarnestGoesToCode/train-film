// T-029: the light behind the glass of the ordinary coach bays.
//
// Two kinds of check, no renderer required. The material (shadePaneLight) is a
// pure function of its wall-local (u, v) and the frame's constants, so the
// shader probes call it directly and read the bytes back. The bay tagging is
// read off the real train faces: trainFaces spreads each face, so the shared
// bayTag and the bayBase flag survive onto the faces the glass pass sees.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { shadePaneLight } from '../src/pane-light.js';
import { trainFaces } from '../src/train.js';
import { coachX } from '../src/timeline.js';

// The bay's base colour before any light: a mid amber, so both the warm pool
// and the dark gasket falloff have room to move.
const BASE = [200, 150, 80, 255];

// Shade one pixel of a fresh buffer and return its RGB.
function shade(u, v, k) {
  const d = new Uint8ClampedArray(BASE);
  shadePaneLight(d, 0, u, v, k);
  return d;
}

test('the glass darkens at the gasket and warms at the centre', () => {
  const k = { amt: 1, ang: 0, side: 1, detail: 1 };
  const edge = shade(0.0, 0.46, k); // hard against the gasket
  const centre = shade(0.5, 0.46, k); // the warm pool and its core

  // The edge is darker than the unlit base in every channel...
  assert.ok(edge[0] < BASE[0], 'edge red darkens');
  assert.ok(edge[1] < BASE[1], 'edge green darkens');
  assert.ok(edge[2] < BASE[2], 'edge blue darkens');
  // ...by a clear falloff, but not black: 15-25% in the red channel.
  const dark = (BASE[0] - edge[0]) / BASE[0];
  assert.ok(dark >= 0.15 && dark <= 0.25, `gasket falloff ${dark} outside 15-25%`);

  // The centre is brighter than the base and stays warm: red over green over
  // blue, the lit compartment read from outside.
  assert.ok(centre[0] > BASE[0], 'centre is lit');
  assert.ok(centre[0] > centre[1] && centre[1] > centre[2], 'centre stays warm');
});

test('the cool reflection moves with the view angle', () => {
  // Sweep the top third at two yaw angles and find where the reflection is
  // brightest. The glint and the ridge ride with the view, so the peak must
  // move with the angle rather than stay locked to the screen.
  const peak = (ang) => {
    let bestU = -1;
    let best = -1;
    for (let u = 0; u <= 1.0001; u += 0.005) {
      const d = shade(u, 0.8, { amt: 1, ang, side: 1, detail: 1 });
      const s = d[0] + d[1] + d[2];
      if (s > best) {
        best = s;
        bestU = u;
      }
    }
    return bestU;
  };
  const a = peak(0);
  const b = peak(0.5);
  assert.notEqual(a, b, 'reflection peak is angle dependent');
  assert.ok(Math.abs(b - a) > 0.1, `reflection moved only ${Math.abs(b - a)}`);
});

test('the shade is deterministic', () => {
  const k = { amt: 1, ang: 0.3, side: -1, detail: 0.7 };
  const one = shade(0.37, 0.62, k);
  const two = shade(0.37, 0.62, k);
  assert.deepEqual([...one], [...two], 'same input gives the same bytes');
});

test('the bay light holds over three adjacent frames around 22 s', () => {
  // Three adjacent lens yaws, as the camera sweeps through the 22 s beat. No
  // render: the material is a pure function, so the three "frames" are three
  // constant sets. The warm centre must stay warm and lit in each — no
  // temporal noise — and re-shading a frame must reproduce it byte for byte.
  const centreAt = (ang) => shade(0.5, 0.46, { amt: 1, ang, side: 1, detail: 1 });
  const frames = [0.0, 0.02, 0.04].map(centreAt);
  for (const d of frames) {
    assert.ok(d[0] > d[1] && d[1] > d[2], 'warm centre stays warm');
    assert.ok(d[0] > BASE[0], 'warm centre stays lit');
  }
  assert.deepEqual([...centreAt(0.02)], [...frames[1]], 'adjacent frame is stable');
});

test('ordinary bays are tagged and the selected bay stays clear', () => {
  const t = 22;
  const faces = trainFaces(t);
  const bases = faces.filter((f) => f.bayBase === true);

  // There are ordinary bays, and every one carries a shared tag with a seed.
  assert.ok(bases.length > 0, 'there are ordinary bays');
  const tags = new Set();
  for (const f of bases) {
    assert.ok(f.bayTag, 'bay base carries a tag');
    assert.equal(typeof f.bayTag.seed, 'number', 'tag has a numeric seed');
    tags.add(f.bayTag);
  }
  // One base per bay: the number of distinct tags equals the number of bases.
  assert.equal(tags.size, bases.length, 'one tag per bay');

  // The selected opening is never tagged: no bay base sits at its centre.
  const openX = coachX(t);
  for (const f of bases) {
    const cx = (f.pts[0][0] + f.pts[1][0]) / 2;
    assert.ok(Math.abs(cx - openX) > 0.5, 'selected bay stays clear');
  }
});

test('the bay tagging is stable across 22 ± 1/60', () => {
  // The no-render stand-in for three adjacent small renders around 22 s: the
  // bay structure read off three adjacent frames must not jump.
  const seedsAt = (t) => {
    const seeds = new Set();
    for (const f of trainFaces(t)) {
      if (f.bayTag) seeds.add(f.bayTag.seed);
    }
    return [...seeds].sort((a, b) => a - b);
  };
  const a = seedsAt(22 - 1 / 60);
  const b = seedsAt(22);
  const c = seedsAt(22 + 1 / 60);
  assert.deepEqual(a, b, 'tagging is stable frame to frame');
  assert.deepEqual(b, c, 'tagging is stable frame to frame');
  assert.ok(a.length > 0, 'there are tagged bays');
});