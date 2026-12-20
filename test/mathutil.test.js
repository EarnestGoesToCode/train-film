import test from 'node:test';
import assert from 'node:assert/strict';

import { clamp, mix, smoothstep, degToRad } from '../src/mathutil.js';

test('clamp confines a value to [lo, hi]', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-1, 0, 10), 0);
  assert.equal(clamp(11, 0, 10), 10);
  assert.equal(clamp(0, 0, 10), 0);
  assert.equal(clamp(10, 0, 10), 10);
});

test('mix interpolates numbers', () => {
  assert.equal(mix(0, 10, 0), 0);
  assert.equal(mix(0, 10, 1), 10);
  assert.equal(mix(0, 10, 0.25), 2.5);
  assert.equal(mix(5, 5, 0.7), 5);
});

test('smoothstep is 0 below edge0 and 1 above edge1', () => {
  assert.equal(smoothstep(0, 1, -5), 0);
  assert.equal(smoothstep(0, 1, 5), 1);
  assert.equal(smoothstep(2, 4, 2), 0);
  assert.equal(smoothstep(2, 4, 4), 1);
  assert.equal(smoothstep(2, 4, 1.5), 0);
  assert.equal(smoothstep(2, 4, 4.5), 1);
});

test('smoothstep is the cubic t*t*(3-2*t) between the edges', () => {
  // Midpoint of [2, 4] is 3 -> t = 0.5 -> 0.5*0.5*(3-1) = 0.5 exactly.
  assert.equal(smoothstep(2, 4, 3), 0.5);
  const x = 2.5;
  const t = (x - 2) / (4 - 2);
  assert.ok(Math.abs(smoothstep(2, 4, x) - t * t * (3 - 2 * t)) < 1e-12);
  // Monotonically increasing between the edges.
  assert.ok(smoothstep(0, 1, 0.2) < smoothstep(0, 1, 0.5));
  assert.ok(smoothstep(0, 1, 0.5) < smoothstep(0, 1, 0.8));
});

test('degToRad converts degrees to radians', () => {
  assert.equal(degToRad(0), 0);
  assert.ok(Math.abs(degToRad(90) - Math.PI / 2) < 1e-12);
  assert.ok(Math.abs(degToRad(180) - Math.PI) < 1e-12);
  assert.ok(Math.abs(degToRad(60) - Math.PI / 3) < 1e-12);
});