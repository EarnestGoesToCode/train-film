import test from 'node:test';
import assert from 'node:assert/strict';
import { mixColor, gradient, hash2 } from '../src/color.js';

test('mixColor endpoints and middle', () => {
  const a = [0, 100, 200];
  const b = [100, 200, 50];
  assert.deepEqual(mixColor(a, b, 0), [0, 100, 200]);
  assert.deepEqual(mixColor(a, b, 1), [100, 200, 50]);
  assert.deepEqual(mixColor(a, b, 0.5), [50, 150, 125]);
  // t is clamped to 0..1
  assert.deepEqual(mixColor(a, b, -3), [0, 100, 200]);
  assert.deepEqual(mixColor(a, b, 7), [100, 200, 50]);
});

test('gradient at, between and outside stops', () => {
  const stops = [
    [0.0, [10, 20, 30]],
    [0.5, [200, 100, 50]],
    [1.0, [0, 0, 0]],
  ];
  assert.deepEqual(gradient(stops, 0), [10, 20, 30]);
  assert.deepEqual(gradient(stops, 0.5), [200, 100, 50]);
  assert.deepEqual(gradient(stops, 1), [0, 0, 0]);
  assert.deepEqual(gradient(stops, 0.25), [105, 60, 40]);
  // clamps before the first and after the last stop
  assert.deepEqual(gradient(stops, -2), [10, 20, 30]);
  assert.deepEqual(gradient(stops, 4), [0, 0, 0]);
});

test('hash2 is repeatable and in [0, 1)', () => {
  assert.equal(hash2(1, 2), hash2(1, 2));
  assert.equal(hash2(-7, 999), hash2(-7, 999));
  for (let i = 0; i < 500; i++) {
    const h = hash2(i, i * 7 + 3);
    assert.ok(h >= 0 && h < 1, `hash2(${i}, ${i * 7 + 3}) = ${h}`);
  }
});