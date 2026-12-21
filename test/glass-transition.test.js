// Regression tests for the bay transition (T-014): the selected bay matches
// the warm windows at a distance, the reveal of the compartment is continuous
// with no step anywhere from the ride-along to the cutoff, the bay overlay is
// exactly absent by the lens gap where the near plane would cut it (with the
// opposite glass excluded from that check), and the shuttered output changes
// by less than five mean RGB per frame across the crossing, fractional frames
// included. Small renders; times are derived from FPS, never frame numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderLayers, renderFrame, FPS } from '../src/scene.js';
import { createBuffer } from '../src/buffer.js';
import { cameraAt, coachX } from '../src/timeline.js';
import { project } from '../src/camera.js';
import { coachSway, swayPoint } from '../src/sway.js';

const W = 320;
const H = 180;

function render(frame, glass) {
  const buf = createBuffer(W, H);
  renderLayers(buf, frame, { glass });
  return buf;
}

// The opening's projected box in buffer pixels, on the same 2x camera the
// glass pass runs on, or null when a corner is behind the lens or the box is
// off-screen. The same world numbers train.js and cabin.js build the bay with.
function bayBox(frame) {
  const t = frame / FPS;
  const cx = coachX(t);
  const cam = cameraAt(frame, 2 * W, 2 * H);
  const s = coachSway(cx, t);
  const corners = [
    [cx - 0.74, 33.76, -1.6],
    [cx + 0.74, 33.76, -1.6],
    [cx + 0.74, 35.04, -1.6],
    [cx - 0.74, 35.04, -1.6],
  ].map((p) => swayPoint(p, s));
  return boxOf(cam, corners);
}

// The +Z wall's night panes seen through the opening: the only glass that may
// differ once the bay overlay is gone.
function oppositeBox(frame) {
  const t = frame / FPS;
  const cx = coachX(t);
  const cam = cameraAt(frame, 2 * W, 2 * H);
  const s = coachSway(cx, t);
  const corners = [];
  for (let k = -4; k <= 4; k++) {
    const lx = k * 2;
    corners.push(
      [cx + lx - 0.62, 33.9, 1.58],
      [cx + lx + 0.62, 33.9, 1.58],
      [cx + lx + 0.62, 34.9, 1.58],
      [cx + lx - 0.62, 34.9, 1.58],
    );
  }
  return boxOf(cam, corners.map((p) => swayPoint(p, s)), true);
}

// The clipped union box of world corners projected on `cam`, in buffer pixels,
// or null when nothing lands on screen. Corners behind the lens are skipped
// when `skipBack` is set; for the bay they are not (a bay corner behind the
// lens means the aperture is not being looked through at all).
function boxOf(cam, corners, skipBack = false) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let any = false;
  for (const p of corners) {
    const pr = project(cam, p);
    if (!pr) {
      if (skipBack) continue;
      return null;
    }
    any = true;
    if (pr.x < minX) minX = pr.x;
    if (pr.x > maxX) maxX = pr.x;
    if (pr.y < minY) minY = pr.y;
    if (pr.y > maxY) maxY = pr.y;
  }
  if (!any) return null;
  const x0 = Math.max(0, Math.floor(minX / 2));
  const x1 = Math.min(W - 1, Math.ceil(maxX / 2));
  const y0 = Math.max(0, Math.floor(minY / 2));
  const y1 = Math.min(H - 1, Math.ceil(maxY / 2));
  if (x0 > x1 || y0 > y1) return null;
  return [x0, y0, x1, y1];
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

// Mean RGB of the pixels the glass changed inside a box: the selected pane
// itself, without the unshaded wall corners the projected box also covers.
function changedMean(on, off, box) {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = box[1]; y <= box[3]; y++) {
    for (let x = box[0]; x <= box[2]; x++) {
      const i = (y * W + x) * 4;
      let d = 0;
      for (let c = 0; c < 3; c++) d += Math.abs(on.data[i + c] - off.data[i + c]);
      if (d === 0) continue;
      n++;
      r += on.data[i];
      g += on.data[i + 1];
      b += on.data[i + 2];
    }
  }
  return { r: n ? r / n : -1, g: n ? g / n : -1, b: n ? b / n : -1, n };
}

// Mean |on - off| per channel over a box: the glass contribution there.
function boxDelta(on, off, box) {
  let s = 0;
  let n = 0;
  for (let y = box[1]; y <= box[3]; y++) {
    for (let x = box[0]; x <= box[2]; x++) {
      const i = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        s += Math.abs(on.data[i + c] - off.data[i + c]);
        n++;
      }
    }
  }
  return s / n;
}

test('the selected bay matches the warm windows at a distance (19-21 s)', () => {
  for (const t of [19, 20, 21]) {
    const f = t * FPS;
    const box = bayBox(f);
    assert.ok(box, `the bay is off-screen at t=${t}`);
    const on = render(f, true);
    const off = render(f, false);
    const m = changedMean(on, off, box);
    assert.ok(m.n > 0, `the glass changed nothing on the bay at t=${t}`);
    assert.ok(
      m.r > 150,
      `the bay reads r=${m.r.toFixed(1)} at t=${t}, below the warm target 150`,
    );
    assert.ok(
      m.r > m.b + 40,
      `the bay is not gold at t=${t}: r=${m.r.toFixed(1)} b=${m.b.toFixed(1)}`,
    );
  }
});

test('the reveal is continuous: the bay contribution never steps', () => {
  // The glass contribution over the opening, every 0.125 s from the
  // ride-along to the cutoff. The amber layer dissolves and the whole layer
  // fades ahead of the near plane, both smoothsteps, so every consecutive
  // pair stays inside the bound; a cut or a hard switch would step it.
  let prev = null;
  for (let t = 18.25; t <= 25.4501; t += 0.125) {
    const f = t * FPS;
    const box = bayBox(f);
    if (!box) {
      prev = null;
      continue;
    }
    const c = boxDelta(render(f, true), render(f, false), box);
    if (prev !== null) {
      const step = Math.abs(c - prev);
      assert.ok(
        step < 10,
        `the reveal steps by ${step.toFixed(2)} between t=${(t - 0.125).toFixed(3)} and ${t.toFixed(3)}`,
      );
    }
    prev = c;
  }
  // Past the cutoff the bay is gone: what the glass still changes is the
  // opposite panes, a couple of units, not the whole layer.
  const f = 25.35 * FPS;
  const box = bayBox(f);
  assert.ok(box, 'the bay is off-screen at the cutoff check');
  const c = boxDelta(render(f, true), render(f, false), box);
  assert.ok(c < 4, `the bay still contributes ${c.toFixed(2)} past the cutoff`);
});

test('the bay overlay is exactly absent by gap 0.18, excluding the opposite glass', () => {
  const f = 25.32 * FPS;
  const cam = cameraAt(f);
  const gap = -1.6 - cam.pos[2];
  assert.ok(cam.pos[2] < -1.6, 'the lens is not outside at the cutoff');
  assert.ok(
    gap > 0.1 && gap < 0.18,
    `the lens gap ${gap.toFixed(3)} is not inside the cutoff band (0.1, 0.18)`,
  );
  const on = render(f, true);
  const off = render(f, false);
  const box = oppositeBox(f);
  assert.ok(box, 'the opposite glass is not in frame');
  // Outside the opposite glass the two renders must be byte-identical: the
  // bay overlay is exactly zero there, not merely small.
  let leaked = 0;
  let maxLeak = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3]) continue;
      const i = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        const d = Math.abs(on.data[i + c] - off.data[i + c]);
        if (d > 0) {
          leaked++;
          if (d > maxLeak) maxLeak = d;
        }
      }
    }
  }
  assert.equal(
    leaked,
    0,
    `the bay overlay leaks ${leaked} channel values outside the opposite glass (max ${maxLeak})`,
  );
  // The opposite glass itself still carries the pane glass, so the exclusion
  // above is measuring something real.
  let inside = 0;
  for (let y = box[1]; y <= box[3]; y++) {
    for (let x = box[0]; x <= box[2]; x++) {
      const i = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        if (Math.abs(on.data[i + c] - off.data[i + c]) > 0) {
          inside++;
          break;
        }
      }
    }
  }
  assert.ok(inside > 0, 'the opposite glass stopped contributing');
});

test('the shuttered output changes by less than 5 per frame across the crossing', () => {
  // 25.25..25.6 at one-frame steps, plus fractional frames through the
  // near-plane cutoff, which falls at a fractional second between two of them.
  const frames = [];
  for (let f = 25.25 * FPS; f <= 25.6 * FPS + 1e-9; f += 1) frames.push(f);
  for (const df of [-0.75, -0.5, -0.25]) frames.push(25.4 * FPS + df);
  frames.sort((a, b) => a - b);
  let prev = null;
  let prevF = null;
  for (const f of frames) {
    const b = createBuffer(W, H);
    renderFrame(b, f);
    if (prev !== null) {
      const d = meanDelta(prev, b);
      assert.ok(
        d < 5,
        `frames ${prevF}->${f} change by ${d.toFixed(2)}, above 5`,
      );
    }
    prev = b;
    prevF = f;
  }
});