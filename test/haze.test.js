import test from 'node:test';
import assert from 'node:assert/strict';
import { hazeFactor, applyHaze } from '../src/haze.js';

test('hazeFactor is 0 at distance 0 and grows with distance', () => {
  assert.equal(hazeFactor(0, 0.0025), 0);
  // negative distance counts as 0
  assert.equal(hazeFactor(-50, 0.0025), 0);
  const near = hazeFactor(10, 0.0025);
  const far = hazeFactor(500, 0.0025);
  assert.ok(near > 0);
  assert.ok(far > near);
  // always at most 1
  assert.ok(hazeFactor(1e9, 1) <= 1);
  assert.ok(hazeFactor(1e9, 1) > 0.99);
});

test('applyHaze at distance 0 gives the colour, far away the haze colour', () => {
  const colour = [12, 200, 90];
  const haze = [220, 160, 120];
  assert.deepEqual(applyHaze(colour, 0, haze, 0.0025), colour);
  assert.deepEqual(applyHaze(colour, 1e9, haze, 1), haze);
});