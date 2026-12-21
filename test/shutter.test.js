// Tests for the two-sample shutter in src/scene.js. The shutter is the average
// of two complete instantaneous samples at frame - 0.125 and frame + 0.125, so
// these check that exact per-channel math against two direct renderLayers calls
// at those fractional times, plus repeatability and backwards-seek
// determinism. Nothing here snaps a frame to an integer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderFrame, renderLayers, WIDTH, HEIGHT } from '../src/scene.js';
import { createBuffer } from '../src/buffer.js';

const OFF = 0.125;

// The mean renderFrame must produce, channel by channel.
function expectedMean(frame) {
  const a = createBuffer(WIDTH, HEIGHT);
  const b = createBuffer(WIDTH, HEIGHT);
  renderLayers(a, Math.max(0, frame - OFF));
  renderLayers(b, Math.max(0, frame + OFF));
  const out = createBuffer(WIDTH, HEIGHT);
  for (let i = 0; i < out.data.length; i++) {
    out.data[i] = Math.round((a.data[i] + b.data[i]) / 2);
  }
  return out;
}

test('renderFrame is the rounded per-channel mean of the two shutter samples', () => {
  const frame = 450;
  const got = createBuffer(WIDTH, HEIGHT);
  renderFrame(got, frame);
  const want = expectedMean(frame);
  assert.deepEqual(got.data, want.data);
});

test('the shutter math holds at a fractional frame too', () => {
  const frame = 100.5;
  const got = createBuffer(WIDTH, HEIGHT);
  renderFrame(got, frame);
  const want = expectedMean(frame);
  assert.deepEqual(got.data, want.data);
});

test('negative sample time is clamped at the film start', () => {
  // frame 0 samples at -0.125 and +0.125; the first is clamped to 0.
  const got = createBuffer(WIDTH, HEIGHT);
  renderFrame(got, 0);
  const want = expectedMean(0);
  assert.deepEqual(got.data, want.data);
});

test('renderFrame is repeatable', () => {
  const b1 = createBuffer(WIDTH, HEIGHT);
  const b2 = createBuffer(WIDTH, HEIGHT);
  renderFrame(b1, 300);
  renderFrame(b2, 300);
  assert.deepEqual(b1.data, b2.data);
});

test('renderFrame stays deterministic after seeking backwards', () => {
  const fresh = createBuffer(WIDTH, HEIGHT);
  renderFrame(fresh, 900);
  const seeked = createBuffer(WIDTH, HEIGHT);
  renderFrame(seeked, 1500); // forward
  renderFrame(seeked, 100); // backwards
  renderFrame(seeked, 900); // and back again
  assert.deepEqual(seeked.data, fresh.data);
});

test('a fractional frame fills every pixel and does not throw', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  renderFrame(buf, 100.5);
  for (let i = 3; i < buf.data.length; i += 4) {
    assert.notEqual(buf.data[i], 0, `alpha 0 at pixel ${(i - 3) / 4}`);
  }
});
