// Tests for src/env.js: the one per-frame settings object every later pass
// reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { envAt } from '../src/env.js';
import { MOON_DIR } from '../src/sky.js';
import { progressAt, timeAt } from '../src/timeline.js';
import { makeShade } from '../src/lighting.js';

test('envAt carries the progress and time of the frame', () => {
  const env = envAt(900);
  assert.equal(env.progress, progressAt(900));
  assert.equal(env.t, timeAt(900));
});

test('envAt hands out the moon direction', () => {
  const env = envAt(0);
  assert.equal(env.moonDir, MOON_DIR);
});

test('envAt has a sky and a shade', () => {
  const env = envAt(0);
  assert.ok(env.sky, 'env.sky is missing');
  assert.ok(env.shade, 'env.shade is missing');
});

test('envAt shade is a makeShade argument lit by the moon', () => {
  const env = envAt(0);
  assert.equal(env.shade.sunDir, MOON_DIR);
  assert.deepEqual(env.shade.sunColour, [150, 170, 210]);
  assert.equal(env.shade.sunStrength, 0.55);
  // It must be a usable argument for makeShade.
  const shade = makeShade(env.shade);
  assert.equal(typeof shade, 'function');
});

test('envAt returns the same sky and shade objects every frame', () => {
  // Whatever does not change is built once at module load.
  const a = envAt(0);
  const b = envAt(1234);
  assert.equal(a.sky, b.sky);
  assert.equal(a.shade, b.shade);
});