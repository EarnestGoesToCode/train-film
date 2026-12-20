import test from 'node:test';
import assert from 'node:assert/strict';

import { makeShade } from '../src/lighting.js';
import { normalize } from '../src/vec3.js';

const TRI = { pts: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], colour: [100, 150, 200] };

const ENV = {
  sunDir: normalize([-0.35, 0.035, 1]),
  sunColour: [255, 150, 90],
  sunStrength: 0.9,
  skyTop: [120, 115, 150],
  seaBounce: [50, 45, 50],
  haze: [255, 170, 110],
  hazeDensity: 0.0012,
  lights: { lamp: 0, house0: 0, house1: 0, house2: 0 },
  points: [],
};

const sum = (c) => c[0] + c[1] + c[2];

test('a face turned towards the sun is brighter than the same face turned away', () => {
  const shade = makeShade(ENV);
  const towards = shade(TRI, ENV.sunDir, [0, 0, 0], 0);
  const away = shade(TRI, [-ENV.sunDir[0], -ENV.sunDir[1], -ENV.sunDir[2]], [0, 0, 0], 0);
  assert.ok(sum(towards) > sum(away), `towards ${towards} vs away ${away}`);
});

test('an upward face is brighter than a downward one with sunStrength 0', () => {
  const shade = makeShade({ ...ENV, sunStrength: 0 });
  const up = shade(TRI, [0, 1, 0], [0, 0, 0], 0);
  const down = shade(TRI, [0, -1, 0], [0, 0, 0], 0);
  assert.ok(sum(up) > sum(down), `up ${up} vs down ${down}`);
});

test('sunStrength 0 versus 1 only makes faces brighter', () => {
  const off = makeShade({ ...ENV, sunStrength: 0 });
  const on = makeShade({ ...ENV, sunStrength: 1 });
  const normals = [
    [0, 1, 0],
    [0, -1, 0],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
    ENV.sunDir,
  ];
  for (const n of normals) {
    const a = off(TRI, n, [0, 0, 0], 0);
    const b = on(TRI, n, [0, 0, 0], 0);
    for (let c = 0; c < 3; c++) {
      assert.ok(b[c] >= a[c], `channel ${c} got darker for normal ${n}`);
    }
  }
});

test('at depth 0 with white light and no sun the result equals face.colour', () => {
  const shade = makeShade({
    ...ENV,
    sunStrength: 0,
    skyTop: [255, 255, 255],
    seaBounce: [255, 255, 255],
  });
  const out = shade(TRI, [0, 1, 0], [0, 0, 0], 0);
  assert.deepEqual(out, TRI.colour);
});

test('at a huge depth the result equals haze', () => {
  const shade = makeShade(ENV);
  const out = shade(TRI, [0, 1, 0], [0, 0, 0], 1e9);
  for (let c = 0; c < 3; c++) {
    assert.ok(Math.abs(out[c] - ENV.haze[c]) < 1e-6, `channel ${c}: ${out[c]}`);
  }
});

test('a point light brightens a face that looks at it, not one that looks away, and less with distance', () => {
  const p = { pos: [0, 5, 0], colour: [255, 0, 0], strength: 1, radius: 10 };
  const shade = makeShade({ ...ENV, sunStrength: 0, points: [p] });
  const looking = shade(TRI, [0, 0, 1], [0, 0, -5], 0);
  const away = shade(TRI, [0, 0, -1], [0, 0, -5], 0);
  const far = shade(TRI, [0, 0, 1], [0, 0, -50], 0);
  assert.ok(looking[0] > away[0], `looking ${looking} vs away ${away}`);
  assert.ok(looking[0] > far[0], `looking ${looking} vs far ${far}`);
});

test('a tagged face equals the plain lit colour when its light is 0 and glowColour at depth 0 when it is 1', () => {
  const plain = { pts: TRI.pts, colour: TRI.colour };
  const tagged = {
    pts: TRI.pts,
    colour: TRI.colour,
    light: 'lamp',
    glowColour: [255, 236, 170],
  };
  const off = makeShade({ ...ENV, lights: { lamp: 0 } });
  assert.deepEqual(
    off(tagged, [0, 1, 0], [0, 0, 0], 0),
    off(plain, [0, 1, 0], [0, 0, 0], 0),
  );
  const on = makeShade({ ...ENV, sunStrength: 0, lights: { lamp: 1 } });
  const out = on(tagged, [0, 1, 0], [0, 0, 0], 0);
  const glow = [255, 236, 170];
  for (let c = 0; c < 3; c++) {
    assert.ok(Math.abs(out[c] - glow[c]) < 1e-6, `channel ${c}: ${out[c]}`);
  }
});

test('missing lights or points does not throw', () => {
  const shade = makeShade({
    sunDir: ENV.sunDir,
    sunColour: ENV.sunColour,
    sunStrength: 0.5,
    skyTop: ENV.skyTop,
    seaBounce: ENV.seaBounce,
    haze: ENV.haze,
    hazeDensity: ENV.hazeDensity,
  });
  const out = shade(
    { pts: TRI.pts, colour: [10, 20, 30], light: 'lamp', glowColour: [1, 2, 3] },
    [0, 1, 0],
    [0, 0, 0],
    5,
  );
  for (let c = 0; c < 3; c++) {
    assert.ok(Number.isFinite(out[c]) && out[c] >= 0 && out[c] <= 255);
  }
});

test('results are always within 0..255 and never NaN', () => {
  const shade = makeShade({
    ...ENV,
    lights: { lamp: 1 },
    points: [{ pos: [0, 5, 0], colour: [255, 255, 255], strength: 5, radius: 1 }],
  });
  const normals = [
    [0, 1, 0],
    [0, -1, 0],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
    normalize([0.6, 0.6, 0.6]),
    normalize([-0.6, -0.6, -0.6]),
  ];
  for (const n of normals) {
    for (const depth of [0, 1, 100, 1e6]) {
      const out = shade(TRI, n, [0, 0, 0], depth);
      for (let c = 0; c < 3; c++) {
        assert.ok(Number.isFinite(out[c]), `NaN at depth ${depth}`);
        assert.ok(out[c] >= 0 && out[c] <= 255, `out of range at depth ${depth}`);
      }
    }
  }
});