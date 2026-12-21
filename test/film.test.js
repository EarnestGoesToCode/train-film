// Tests for src/film.js: the rate and the length live here and nowhere else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FPS, FRAMES, DURATION } from '../src/film.js';

test('FPS is 60', () => {
  assert.equal(FPS, 60);
});

test('FRAMES is 1800', () => {
  assert.equal(FRAMES, 1800);
});

test('DURATION is exactly 30 seconds', () => {
  assert.equal(DURATION, 30);
});

test('FRAMES / FPS is a whole number of seconds', () => {
  const seconds = FRAMES / FPS;
  assert.equal(seconds, Math.floor(seconds));
  assert.equal(seconds, DURATION);
});