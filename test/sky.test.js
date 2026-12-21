// Tests for src/sky.js: the moon direction, the gradient, the moon glow and
// the stable star field.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MOON_DIR, skyColor, moonGlow, stars } from '../src/sky.js';
import { cameraAt } from '../src/timeline.js';
import { length } from '../src/vec3.js';

test('MOON_DIR is unit length', () => {
  assert.ok(Math.abs(length(MOON_DIR) - 1) < 1e-9);
});

test('skyColor(0) is lighter than skyColor(1)', () => {
  const horizon = skyColor(0);
  const overhead = skyColor(1);
  for (let i = 0; i < 3; i++) {
    assert.ok(horizon[i] > overhead[i], `channel ${i} is not lighter at the horizon`);
  }
});

test('moonGlow(1) is far larger than moonGlow(0.9)', () => {
  const disc = moonGlow(1);
  const near = moonGlow(0.9);
  assert.ok(disc > 20 * near, `moonGlow(1)=${disc} is not far above moonGlow(0.9)=${near}`);
});

test('moonGlow is zero for a ray away from the moon', () => {
  assert.equal(moonGlow(0), 0);
  assert.equal(moonGlow(-0.5), 0);
});

test('stars gives the same value for the same inputs twice', () => {
  const cam = cameraAt(0);
  const a = stars(640, 200, cam);
  const b = stars(640, 200, cam);
  assert.equal(a, b);
});

test('stars is in 0..1', () => {
  const cam = cameraAt(300);
  for (let y = 0; y < 720; y += 37) {
    for (let x = 0; x < 1280; x += 53) {
      const s = stars(x, y, cam);
      assert.ok(s >= 0 && s <= 1, `stars(${x}, ${y}) = ${s} is out of range`);
    }
  }
});