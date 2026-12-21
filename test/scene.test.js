// Tests for src/scene.js: the whole frame in one call. Fractional frames are
// exercised explicitly, because the shutter depends on them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderFrame, renderLayers, WIDTH, HEIGHT } from '../src/scene.js';
import { createBuffer } from '../src/buffer.js';

test('renderFrame fills every pixel (no alpha stays 0)', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  renderFrame(buf, 0);
  for (let i = 3; i < buf.data.length; i += 4) {
    assert.notEqual(buf.data[i], 0, `alpha 0 at pixel ${(i - 3) / 4}`);
  }
});

test('the same frame twice gives the same bytes', () => {
  const buf1 = createBuffer(WIDTH, HEIGHT);
  const buf2 = createBuffer(WIDTH, HEIGHT);
  renderFrame(buf1, 100);
  renderFrame(buf2, 100);
  assert.deepEqual(buf1.data, buf2.data);
});

test('frame 0 and frame 900 differ', () => {
  const buf1 = createBuffer(WIDTH, HEIGHT);
  const buf2 = createBuffer(WIDTH, HEIGHT);
  renderFrame(buf1, 0);
  renderFrame(buf2, 900);
  let differs = false;
  for (let i = 0; i < buf1.data.length; i++) {
    if (buf1.data[i] !== buf2.data[i]) {
      differs = true;
      break;
    }
  }
  assert.ok(differs, 'frame 0 and frame 900 are identical');
});

test('a frame with post: false differs from the default', () => {
  const bufDefault = createBuffer(WIDTH, HEIGHT);
  const bufNoPost = createBuffer(WIDTH, HEIGHT);
  renderFrame(bufDefault, 300);
  renderLayers(bufNoPost, 300, { post: false });
  let differs = false;
  for (let i = 0; i < bufDefault.data.length; i++) {
    if (bufDefault.data[i] !== bufNoPost.data[i]) {
      differs = true;
      break;
    }
  }
  assert.ok(differs, 'post: false made no difference');
});

test('renderFrame at frame 100.5 fills every pixel and does not throw', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  renderFrame(buf, 100.5);
  for (let i = 3; i < buf.data.length; i += 4) {
    assert.notEqual(buf.data[i], 0, `alpha 0 at pixel ${(i - 3) / 4}`);
  }
});

test('one 1280x720 frame renders in under 1 second', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  const started = performance.now();
  renderFrame(buf, 450);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 1000, `a frame took ${elapsed.toFixed(1)} ms`);
});