import test from 'node:test';
import assert from 'node:assert/strict';

import { add, sub, scale, dot, cross, length, normalize, lerp } from '../src/vec3.js';

test('add adds componentwise and returns a new array', () => {
  const a = [1, 2, 3];
  const b = [4, 5, 6];
  const r = add(a, b);
  assert.deepEqual(r, [5, 7, 9]);
  assert.notEqual(r, a);
  assert.notEqual(r, b);
});

test('sub subtracts componentwise', () => {
  assert.deepEqual(sub([5, 7, 9], [4, 5, 6]), [1, 2, 3]);
  assert.deepEqual(sub([-1, -2, -3], [0, 0, 0]), [-1, -2, -3]);
});

test('scale multiplies by a scalar', () => {
  assert.deepEqual(scale([1, 2, 3], 2), [2, 4, 6]);
  assert.deepEqual(scale([1, 2, 3], -1), [-1, -2, -3]);
  assert.deepEqual(scale([1, 2, 3], 0), [0, 0, 0]);
});

test('dot is the scalar product', () => {
  assert.equal(dot([1, 2, 3], [4, 5, 6]), 32);
  assert.equal(dot([1, 0, 0], [0, 1, 0]), 0);
  assert.equal(dot([0, 0, 0], [7, 8, 9]), 0);
});

test('cross is the vector product', () => {
  assert.deepEqual(cross([1, 0, 0], [0, 1, 0]), [0, 0, 1]);
  assert.deepEqual(cross([0, 1, 0], [0, 0, 1]), [1, 0, 0]);
  assert.deepEqual(cross([0, 0, 1], [1, 0, 0]), [0, 1, 0]);
  assert.deepEqual(cross([1, 2, 3], [1, 2, 3]), [0, 0, 0]);
  assert.deepEqual(cross([1, 0, 0], [1, 0, 0]), [0, 0, 0]);
});

test('length is the euclidean norm', () => {
  assert.equal(length([3, 4, 0]), 5);
  assert.equal(length([0, 0, 0]), 0);
  assert.ok(Math.abs(length([1, 2, 3]) - Math.sqrt(14)) < 1e-12);
});

test('normalize returns a unit vector', () => {
  const n = normalize([0, 3, 4]);
  assert.deepEqual(n, [0, 0.6, 0.8]);
  assert.ok(Math.abs(length(n) - 1) < 1e-12);
  const m = normalize([10, 10, 10]);
  assert.ok(Math.abs(length(m) - 1) < 1e-12);
  assert.ok(Math.abs(m[0] - 1 / Math.sqrt(3)) < 1e-12);
  assert.equal(m[0], m[1]);
  assert.equal(m[1], m[2]);
});

test('normalize of the zero vector is [0, 0, 0], never NaN', () => {
  const z = normalize([0, 0, 0]);
  assert.deepEqual(z, [0, 0, 0]);
  assert.ok(!z.some(Number.isNaN));
});

test('lerp interpolates between two vectors', () => {
  assert.deepEqual(lerp([0, 0, 0], [10, 20, 30], 0), [0, 0, 0]);
  assert.deepEqual(lerp([0, 0, 0], [10, 20, 30], 1), [10, 20, 30]);
  assert.deepEqual(lerp([0, 0, 0], [10, 20, 30], 0.5), [5, 10, 15]);
  assert.deepEqual(lerp([1, 1, 1], [1, 1, 1], 0.25), [1, 1, 1]);
});

test('no function mutates its inputs', () => {
  // ES modules are strict mode, so writing to a frozen array throws.
  const a = Object.freeze([1, 2, 3]);
  const b = Object.freeze([-4, 5, 6]);
  add(a, b);
  sub(a, b);
  scale(a, 2);
  dot(a, b);
  cross(a, b);
  length(a);
  normalize(a);
  normalize(b);
  lerp(a, b, 0.5);
  assert.deepEqual(a, [1, 2, 3]);
  assert.deepEqual(b, [-4, 5, 6]);
});