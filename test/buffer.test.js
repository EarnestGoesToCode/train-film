import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuffer,
  clear,
  setPixel,
  getPixel,
  blendPixel,
  addPixel,
} from '../src/buffer.js';

test('createBuffer allocates width*height*4 bytes of RGBA data', () => {
  const buf = createBuffer(4, 3);
  assert.equal(buf.width, 4);
  assert.equal(buf.height, 3);
  assert.ok(buf.data instanceof Uint8ClampedArray);
  assert.equal(buf.data.length, 4 * 3 * 4);
});

test('clear fills every pixel', () => {
  const buf = createBuffer(3, 2);
  clear(buf, 10, 20, 30, 40);
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 3; x++) {
      assert.deepEqual(getPixel(buf, x, y), [10, 20, 30, 40]);
    }
  }
});

test('setPixel/getPixel round trip', () => {
  const buf = createBuffer(5, 5);
  clear(buf, 0, 0, 0, 0);
  setPixel(buf, 3, 4, 111, 222, 33, 44);
  assert.deepEqual(getPixel(buf, 3, 4), [111, 222, 33, 44]);
  // neighbouring pixels are untouched
  assert.deepEqual(getPixel(buf, 0, 0), [0, 0, 0, 0]);
  assert.deepEqual(getPixel(buf, 4, 3), [0, 0, 0, 0]);
});

test('out-of-bounds set/get/blend/add do not throw and change nothing', () => {
  const buf = createBuffer(4, 3);
  clear(buf, 1, 2, 3, 4);
  const before = [...buf.data];

  setPixel(buf, 4, 0, 9, 9, 9, 9); // x === width must NOT wrap into row 1
  setPixel(buf, 0, 3, 9, 9, 9, 9); // y === height
  setPixel(buf, -1, 0, 9, 9, 9, 9);
  setPixel(buf, 0, -1, 9, 9, 9, 9);
  blendPixel(buf, 4, 0, 9, 9, 9, 0.5);
  blendPixel(buf, -1, -1, 9, 9, 9, 0.5);
  addPixel(buf, 4, 1, 9, 9, 9);
  addPixel(buf, 1, 3, 9, 9, 9);

  assert.deepEqual([...buf.data], before);
  assert.equal(getPixel(buf, 4, 0), null);
  assert.equal(getPixel(buf, 0, 3), null);
  assert.equal(getPixel(buf, -1, 0), null);
  assert.equal(getPixel(buf, 0, -1), null);
  // where a wrapped x=width write would land is still untouched
  assert.deepEqual(getPixel(buf, 0, 1), [1, 2, 3, 4]);
});

test('blendPixel blends source over destination at alpha 0, 0.5 and 1', () => {
  const buf = createBuffer(1, 1);
  setPixel(buf, 0, 0, 100, 100, 100, 255);

  blendPixel(buf, 0, 0, 200, 200, 200, 0);
  assert.deepEqual(getPixel(buf, 0, 0), [100, 100, 100, 255]);

  blendPixel(buf, 0, 0, 200, 200, 200, 0.5);
  assert.deepEqual(getPixel(buf, 0, 0), [150, 150, 150, 255]);

  blendPixel(buf, 0, 0, 0, 0, 0, 1);
  assert.deepEqual(getPixel(buf, 0, 0), [0, 0, 0, 255]);
});

test('blendPixel keeps the result alpha at 255', () => {
  const buf = createBuffer(1, 1);
  setPixel(buf, 0, 0, 0, 0, 0, 0);
  blendPixel(buf, 0, 0, 10, 20, 30, 0.5);
  assert.equal(getPixel(buf, 0, 0)[3], 255);
});

test('addPixel adds colour and saturates at 255', () => {
  const buf = createBuffer(1, 1);
  setPixel(buf, 0, 0, 200, 10, 5, 255);
  addPixel(buf, 0, 0, 100, 200, 0);
  assert.deepEqual(getPixel(buf, 0, 0), [255, 210, 5, 255]);
  addPixel(buf, 0, 0, 100, 100, 100);
  assert.deepEqual(getPixel(buf, 0, 0), [255, 255, 105, 255]);
});