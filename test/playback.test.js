// Tests for T-011: the live player's timing and scrub range, the title of
// index.html, the dashboard's timing import, and the still selection in
// render.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FPS, FRAMES, DURATION } from '../src/film.js';
import { frameAt, scrubMax } from '../src/player.js';
import { stillFrames } from '../render.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

test('frameAt maps whole seconds to the exact frame', () => {
  assert.equal(frameAt(0), 0);
  assert.equal(frameAt(7), 7 * FPS);
  assert.equal(frameAt(17), 17 * FPS);
  assert.equal(frameAt(24), 24 * FPS);
});

test('frameAt is exact for every frame the scrub can ask for', () => {
  // Seeking divides by FPS and the player multiplies back; n / FPS * FPS
  // is not always n in floating point (22 frames of 1800 miss at 60 fps),
  // so every frame must survive the round trip.
  for (let n = 0; n < FRAMES; n++) {
    assert.equal(frameAt(n / FPS), n, `frame ${n} did not survive the round trip`);
  }
});

test('frameAt stays inside the film and clamps at the ends', () => {
  assert.equal(frameAt(-1), 0);
  assert.equal(frameAt(DURATION), FRAMES - 1);
  // Half a frame before the end the clock is still the last frame.
  assert.equal(frameAt(DURATION - 1 / (2 * FPS)), FRAMES - 1);
});

test('scrubMax is the last frame, and the player derives the range at runtime', () => {
  assert.equal(scrubMax(), FRAMES - 1);
  const src = read('src/player.js');
  assert.match(
    src,
    /scrub\.max\s*=\s*String\(scrubMax\(\)\)/,
    'player.js does not set scrub.max from scrubMax()',
  );
  assert.ok(
    !/scrub\.max\s*=\s*['"]\d/.test(src),
    'player.js hardcodes a numeric scrub.max',
  );
});

test('index.html is titled Night Train', () => {
  const html = read('index.html');
  assert.match(html, /<title>\s*Night Train\s*<\/title>/);
  assert.match(html, /<h1[^>]*>\s*Night Train\s*<\/h1>/);
});

test('dashboard.html reads the rate from src/film.js', () => {
  const html = read('dashboard.html');
  assert.match(
    html,
    /import\s+\{\s*FPS\s*\}\s+from\s+['"]\.\/src\/film\.js['"]/,
    'dashboard.html does not import FPS from ./src/film.js',
  );
  assert.ok(
    !/FPS\s*=\s*\d/.test(html),
    'dashboard.html still hardcodes the rate',
  );
});

test('the stills show the four beats and the ending', () => {
  assert.deepEqual(stillFrames(), [0, 7 * FPS, 17 * FPS, 24 * FPS, FRAMES - 1]);
});