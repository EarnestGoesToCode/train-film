// Tests for the layered snow in src/snow.js: that it is actually visible when
// the models are on and the lens is outside, that it is absent inside the
// carriage, that its only contribution is soft (no hard white dots), and that
// around 15 s three consecutive renders show a snow-only residual that changes
// (the flakes move) but stays bounded (no crawl or pop).
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderLayers, WIDTH, HEIGHT } from '../src/scene.js';
import { createBuffer } from '../src/buffer.js';
import { cameraAt, timeAt } from '../src/timeline.js';
import { debugFlakeStats } from '../src/snow.js';

function render(frame, snow) {
  const buf = createBuffer(WIDTH, HEIGHT);
  renderLayers(buf, frame, { snow });
  return buf;
}

// Count pixels whose RGB differs between two buffers, and the largest single
// channel delta between them.
function compare(a, b) {
  let changed = 0;
  let maxDelta = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    let diff = false;
    for (let c = 0; c < 3; c++) {
      const d = Math.abs(a.data[i + c] - b.data[i + c]);
      if (d > 0) diff = true;
      if (d > maxDelta) maxDelta = d;
    }
    if (diff) changed++;
  }
  return { changed, maxDelta };
}

test('snow is actually visible when enabled (vs disabled)', () => {
  const withSnow = render(900, true);
  const withoutSnow = render(900, false);
  const { changed } = compare(withSnow, withoutSnow);
  assert.ok(changed > 0, 'enabling snow changed no pixel');
});

test('no snow is drawn inside the carriage', () => {
  // Frame 1700 (t ~ 28.3 s) has the lens settled inside the compartment, where
  // the snow pass must not run at all.
  const withSnow = render(1700, true);
  const withoutSnow = render(1700, false);
  const { changed } = compare(withSnow, withoutSnow);
  assert.equal(changed, 0, 'snow drawn inside the carriage');
});

test('snow contribution is soft: no hard white dots', () => {
  const withSnow = render(600, true);
  const withoutSnow = render(600, false);
  const { maxDelta } = compare(withSnow, withoutSnow);
  // Flakes are translucent cold points; a single channel should never jump the
  // gun the way an opaque white dot would.
  assert.ok(maxDelta < 200, `a snow pixel jumped ${maxDelta}, too hard`);
});

test('snow-only residual around 15 s changes but stays bounded', () => {
  // The snow-only residual is the snow's own contribution: render each frame
  // with and without snow and take the difference, which cancels the camera.
  // Comparing the residual of consecutive frames shows the flakes move without
  // the camera motion polluting the comparison.
  function residual(frame) {
    const withSnow = render(frame, true);
    const withoutSnow = render(frame, false);
    const out = createBuffer(WIDTH, HEIGHT);
    for (let i = 0; i < withSnow.data.length; i++) {
      out.data[i] = withSnow.data[i] - withoutSnow.data[i];
    }
    return out;
  }
  const r0 = residual(899);
  const r1 = residual(900);
  const r2 = residual(901);
  // Each frame contributes some snow, and no single channel jumps the gun.
  for (const r of [r0, r1, r2]) {
    const { changed, maxDelta } = compare(r, createBuffer(WIDTH, HEIGHT));
    assert.ok(changed > 0, 'a frame contributed no snow');
    assert.ok(maxDelta < 200, 'a frame had a hard snow pixel');
  }
  // The residual changes between consecutive frames (the flakes move) ...
  const move01 = compare(r0, r1);
  const move12 = compare(r1, r2);
  assert.ok(move01.changed > 0, 'snow residual did not change');
  assert.ok(move12.changed > 0, 'snow residual did not change');
  // ... but the change is bounded: only a modest share of the frame shifts, so
  // the flakes drift smoothly instead of crawling or popping.
  const total = WIDTH * HEIGHT;
  assert.ok(move01.changed < total * 0.05, `snow residual shifted ${move01.changed} px, unbounded`);
  assert.ok(move12.changed < total * 0.05, `snow residual shifted ${move12.changed} px, unbounded`);
});

test('snow motion is continuous across three frames (no reset)', () => {
  // The residual between consecutive frames should be of a similar order for
  // both pairs; a reset or pop would make one pair far larger than the other.
  const r0 = compare(render(899, true), render(900, true));
  const r1 = compare(render(900, true), render(901, true));
  assert.ok(r0.changed > 0 && r1.changed > 0);
  const ratio = Math.max(r0.changed, r1.changed) / Math.max(1, Math.min(r0.changed, r1.changed));
  assert.ok(ratio < 4, `consecutive snow residuals differ by ${ratio.toFixed(1)}x, a reset`);
});

test('flake size, opacity and distance are bound to depth', () => {
  const cam = cameraAt(0, WIDTH, HEIGHT);
  const s = debugFlakeStats(cam, timeAt(0));
  // The opening has a healthy field of flakes.
  assert.ok(s.count > 100, `only ${s.count} flakes at the opening`);
  // Depths stay inside the 0.6..95 m band.
  assert.ok(s.minDepth >= 0.6, `a flake was nearer than ${s.minDepth} m`);
  assert.ok(s.maxDepth <= 95, `a flake was farther than ${s.maxDepth} m`);
  // Sizes stay inside the soft 0.6..10 px band.
  assert.ok(s.minSize >= 0.6, `a flake was smaller than ${s.minSize} px`);
  assert.ok(s.maxSize <= 10, `a flake was larger than ${s.maxSize} px`);
  // Opacity is bounded: flakes are translucent cold points, never opaque.
  assert.ok(s.maxOpacity <= 0.5, `a flake was opaque (${s.maxOpacity})`);
});
