// Tests for the glass pass in src/glass.js: frost, breath fog and the
// transparent window crossing. Small (320x180) renderLayers comparisons at
// 24 s and 26 s with the glass enabled vs disabled check that the contribution
// is visible and localized, that the glass has edge/centre contrast rather than
// a uniform overlay, that the render is deterministic, that three adjacent
// frames change smoothly, and that the glass centre goes near-black once the
// coach reaches the next tunnel. Times are derived from FPS, never frame numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderLayers, FPS } from '../src/scene.js';
import { createBuffer } from '../src/buffer.js';

const W = 320;
const H = 180;

function render(frame, glass) {
  const buf = createBuffer(W, H);
  renderLayers(buf, frame, { glass });
  return buf;
}

// Count pixels whose RGB differs between two buffers and the largest single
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

// Mean absolute per-channel RGB difference between two buffers.
function meanDelta(a, b) {
  let s = 0;
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      s += Math.abs(a.data[i + c] - b.data[i + c]);
      n++;
    }
  }
  return s / n;
}

// Mean glass residual in the outer band of the changed bounding box versus its
// centre region. The bounding box is the pixels the glass touched; the outer
// band is the outer 15% of that box on any side, the centre the rest. A glass
// pass that shaded a uniform overlay would give the two regions the same mean;
// real glass (frost at the rim, condensation and reflection towards the middle)
// gives them different means.
function edgeCentre(a, b) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let changed = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    let diff = false;
    for (let c = 0; c < 3; c++) if (Math.abs(a.data[i + c] - b.data[i + c]) > 0) diff = true;
    if (!diff) continue;
    changed++;
    const px = (i / 4) % W;
    const py = Math.floor(i / 4 / W);
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  if (!changed) return null;
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const ix = Math.floor(bw * 0.15);
  const iy = Math.floor(bh * 0.15);
  let outer = 0;
  let on = 0;
  let centre = 0;
  let cn = 0;
  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      const isOuter = px < minX + ix || px > maxX - ix || py < minY + iy || py > maxY - iy;
      const i = (py * W + px) * 4;
      let d = 0;
      for (let c = 0; c < 3; c++) d += Math.abs(a.data[i + c] - b.data[i + c]);
      d /= 3;
      if (isOuter) {
        outer += d;
        on++;
      } else {
        centre += d;
        cn++;
      }
    }
  }
  return {
    changed,
    outer: on ? outer / on : 0,
    centre: cn ? centre / cn : 0,
    bbox: [minX, minY, maxX, maxY],
  };
}

// Brightness statistics over the pixels the glass touched: the mean RGB
// brightness of the enabled render there, and the fraction of those pixels that
// read near-black (every channel below 25).
function glassPixelStats(frame) {
  const on = render(frame, true);
  const off = render(frame, false);
  let n = 0;
  let sum = 0;
  let dark = 0;
  for (let i = 0; i < on.data.length; i += 4) {
    let diff = false;
    for (let c = 0; c < 3; c++) if (Math.abs(on.data[i + c] - off.data[i + c]) > 0) diff = true;
    if (!diff) continue;
    n++;
    const bri = (on.data[i] + on.data[i + 1] + on.data[i + 2]) / 3;
    sum += bri;
    if (bri < 25) dark++;
  }
  return { n, meanBri: n ? sum / n : 0, darkFrac: n ? dark / n : 0 };
}

test('the glass is visible and localized when enabled (24 s and 26 s)', () => {
  for (const t of [24, 26]) {
    const frame = t * FPS;
    const on = render(frame, true);
    const off = render(frame, false);
    const { changed, maxDelta } = compare(on, off);
    assert.ok(changed > 0, `the glass changed no pixel at t=${t}`);
    // Localized: the glass sits on the glass, not over the whole screen.
    assert.ok(
      changed < W * H * 0.85,
      `the glass filled ${changed} px at t=${t}, not localized`,
    );
    // Soft: glass is translucent, no pixel jumps the gun the way an opaque
    // white outline would.
    assert.ok(maxDelta < 200, `a glass pixel jumped ${maxDelta} at t=${t}, too hard`);
  }
});

test('the glass has edge/centre contrast, not a uniform overlay (24 s and 26 s)', () => {
  for (const t of [24, 26]) {
    const frame = t * FPS;
    const ec = edgeCentre(render(frame, true), render(frame, false));
    assert.ok(ec, `the glass changed no pixel at t=${t}`);
    assert.ok(ec.outer > 0, `no glass contribution at the rim at t=${t}`);
    assert.ok(ec.centre > 0, `no glass contribution at the centre at t=${t}`);
    assert.ok(
      Math.abs(ec.outer - ec.centre) > 1,
      `the glass is uniform at t=${t}: rim=${ec.outer.toFixed(2)} centre=${ec.centre.toFixed(2)}`,
    );
  }
});

test('the glass render is deterministic', () => {
  const a = render(24 * FPS, true);
  const b = render(24 * FPS, true);
  assert.deepEqual(a.data, b.data, 'the same glass frame rendered twice differs');
});

test('three adjacent frames at 24 s and 26 s change smoothly', () => {
  for (const t of [24, 26]) {
    const f0 = t * FPS;
    const bufs = [render(f0, true), render(f0 + 1, true), render(f0 + 2, true)];
    // Nonzero: the shot is moving, so adjacent frames are not identical.
    assert.notDeepEqual(bufs[0].data, bufs[1].data, `${f0} and ${f0 + 1} identical at t=${t}`);
    assert.notDeepEqual(bufs[1].data, bufs[2].data, `${f0 + 1} and ${f0 + 2} identical at t=${t}`);
    // Smooth: the change stays bounded, so nothing crawls or pops.
    const d01 = meanDelta(bufs[0], bufs[1]);
    const d12 = meanDelta(bufs[1], bufs[2]);
    assert.ok(d01 < 12, `delta ${f0}->${f0 + 1} too large at t=${t}: ${d01.toFixed(2)}`);
    assert.ok(d12 < 12, `delta ${f0 + 1}->${f0 + 2} too large at t=${t}: ${d12.toFixed(2)}`);
  }
});

test('the glass centre goes near-black after the tunnel', () => {
  // Before the tunnel (26 s) the panes are clear cold blue; after it (29 s,
  // past the 28.7 s darkening) the glass reads near-black with only faint
  // frost and warm reflections left.
  const before = glassPixelStats(26 * FPS);
  const after = glassPixelStats(29 * FPS);
  assert.ok(before.n > 0, 'the glass changed no pixel before the tunnel');
  assert.ok(after.n > 0, 'the glass changed no pixel after the tunnel');
  assert.ok(
    after.darkFrac > 0.5,
    `the glass is not near-black after the tunnel (darkFrac=${after.darkFrac.toFixed(2)})`,
  );
  assert.ok(
    after.meanBri < 40,
    `the glass centre is too bright after the tunnel (meanBri=${after.meanBri.toFixed(1)})`,
  );
  assert.ok(
    after.meanBri < before.meanBri,
    'the glass did not darken after the tunnel',
  );
});