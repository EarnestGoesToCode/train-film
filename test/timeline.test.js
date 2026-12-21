// Tests for src/timeline.js: the camera path and the progress number work in
// seconds or normalized progress, accept fractional frames, and never jerk.
import test from 'node:test';
import assert from 'node:assert/strict';
import { timeAt, cameraAt, progressAt } from '../src/timeline.js';
import { FPS, FRAMES, DURATION } from '../src/film.js';

test('timeAt(FRAMES) equals DURATION', () => {
  assert.equal(timeAt(FRAMES), DURATION);
});

test('progressAt is 0 at frame 0 and 1 at FRAMES - 1', () => {
  assert.equal(progressAt(0), 0);
  assert.equal(progressAt(FRAMES - 1), 1);
});

test('progressAt never decreases across 90 sampled frames', () => {
  let prev = -1;
  for (let i = 0; i < 90; i++) {
    const frame = (i * (FRAMES - 1)) / 89;
    const p = progressAt(frame);
    assert.ok(p >= prev, `progressAt decreased at sample ${i}`);
    prev = p;
  }
});

test('cameraAt(100.5).pos lies componentwise between its whole neighbours', () => {
  const a = cameraAt(100).pos;
  const b = cameraAt(100.5).pos;
  const c = cameraAt(101).pos;
  for (let i = 0; i < 3; i++) {
    const lo = Math.min(a[i], c[i]);
    const hi = Math.max(a[i], c[i]);
    assert.ok(
      b[i] >= lo && b[i] <= hi,
      `component ${i} of cameraAt(100.5).pos is outside its neighbours`,
    );
  }
});

test('timeAt(100.5) is strictly between timeAt(100) and timeAt(101)', () => {
  const a = timeAt(100);
  const b = timeAt(100.5);
  const c = timeAt(101);
  assert.ok(a < b && b < c);
});

test('the camera step between consecutive whole frames never exceeds 1.5 m', () => {
  let prev = cameraAt(0).pos;
  for (let f = 1; f < FRAMES; f++) {
    const cur = cameraAt(f).pos;
    const dx = cur[0] - prev[0];
    const dy = cur[1] - prev[1];
    const dz = cur[2] - prev[2];
    const step = Math.sqrt(dx * dx + dy * dy + dz * dz);
    assert.ok(step <= 1.5, `step between frame ${f - 1} and ${f} is ${step} m`);
    prev = cur;
  }
});

test('timeAt works in seconds: one second is FPS frames', () => {
  assert.equal(timeAt(FPS), 1);
  assert.ok(Math.abs(timeAt(FRAMES - 1) - DURATION) < 1 / FPS);
});