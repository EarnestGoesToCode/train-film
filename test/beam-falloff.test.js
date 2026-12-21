// Tests for T-015: the headlamp beam's corrected facing, its axial and radial
// falloff, and the washout limits at 12.6 s. The facing is dominated by the
// beam axis towards the camera, so a head-on beam reads broader and brighter
// than a side-on one even when both lenses aim at the lamp identically. The
// cone is bright mist at the lamp, about 35% of it at halfway, a soft bell
// across, and nothing at the end; at 12.6 s the frame must not blow out and
// successive frames must change smoothly. No Node imports beyond node:test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TUNNEL, beamAt, beamIntensity, beamFacing } from '../src/tunnel.js';
import { renderFrame, WIDTH, HEIGHT } from '../src/scene.js';
import { createBuffer } from '../src/buffer.js';
import { cameraAt } from '../src/timeline.js';
import { createCamera, project } from '../src/camera.js';
import { FPS } from '../src/film.js';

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

// A camera at `pos` looking at `target`, built the same way the timeline does.
function cameraFacing(pos, target) {
  return createCamera({ pos, target, fov: 55, width: WIDTH, height: HEIGHT });
}

const T = 12.6; // the beam's polish window: 11-13 s

// --- the corrected facing ---

test('the facing is dominated by the beam axis, not the camera gaze', () => {
  const beam = beamAt(T);
  const [lx, ly, lz] = beam.lamp;
  // In front of the lamp but aimed 90 degrees away from it: the axis still
  // says head-on, so the facing stays high.
  const away = cameraFacing([lx + 40, ly + 4, lz], [lx + 40, ly + 4, lz - 40]);
  const fAway = beamFacing(away, beam);
  assert.ok(fAway > 0.6, `facing ${fAway} is not dominated by the beam axis`);
  // Side-on and aimed at the lamp: the axis says side-on, so the facing is
  // only the gaze component.
  const side = cameraFacing([lx, ly + 3, lz - 40], [lx, ly, lz]);
  const fSide = beamFacing(side, beam);
  assert.ok(fSide < 0.45, `side-on facing ${fSide} is too high`);
  assert.ok(fAway > fSide, 'the axis does not dominate the gaze');
});

test('a head-on beam is broader and brighter than a side-on one, equally aimed', () => {
  const beam = beamAt(T);
  const [lx, ly, lz] = beam.lamp;
  // Two lenses, both aimed precisely at the lamp: one in front of it, one to
  // the side. The gaze component is equal; only the axis differs.
  const front = cameraFacing([lx + 40, ly + 4, lz], [lx, ly, lz]);
  const side = cameraFacing([lx, ly + 3, lz - 40], [lx, ly, lz]);
  const mid = [lx + beam.dir[0] * 17, ly + beam.dir[1] * 17, lz];
  const iFront = beamIntensity(front, T, mid);
  const iSide = beamIntensity(side, T, mid);
  assert.ok(iFront > 1.3 * iSide, `head-on not brighter (${iFront} vs ${iSide})`);
  // The head-on cone is the wider one: the perpendicular extent above a low
  // threshold at the halfway station.
  const extent = (cam) => {
    let last = 0;
    for (let d = 0; d < 6; d += 0.1) {
      if (beamIntensity(cam, T, [mid[0], mid[1], mid[2] + d]) > 0.02) last = d;
    }
    return last;
  };
  assert.ok(
    extent(front) > extent(side) + 0.5,
    `head-on not broader (${extent(front)} vs ${extent(side)})`,
  );
});

// --- the falloff ---

test('the beam is bright mist at the lamp, ~35% at halfway and nothing at the end', () => {
  const beam = beamAt(T);
  const [lx, ly, lz] = beam.lamp;
  const cam = cameraFacing([lx + 40, ly + 4, lz], [lx, ly, lz]);
  const at = (s) =>
    beamIntensity(cam, T, [lx + beam.dir[0] * s, ly + beam.dir[1] * s, lz]);
  const i0 = at(0.5);
  const iH = at(17);
  assert.ok(i0 > 0.3, `the lamp core is not bright (${i0})`);
  assert.ok(iH > 0.3 * i0 && iH < 0.42 * i0, `halfway fraction ${(iH / i0).toFixed(3)}`);
  assert.ok(at(33.5) < 0.02 * i0, `the far end is still lit (${at(33.5) / i0})`);
  assert.ok(at(2) > at(8) && at(8) > at(17) && at(17) > at(26), 'not monotonic along the axis');
});

test('the radial falloff is a soft bell, densest on the axis and symmetric', () => {
  const beam = beamAt(T);
  const [lx, ly, lz] = beam.lamp;
  // The side-on camera's facing is exactly the gaze weight, so the cone at
  // s = 17 is about 2.4 m in radius; the distances below are half, once and
  // twice that radius.
  const side = cameraFacing([lx, ly + 3, lz - 40], [lx, ly, lz]);
  const at = (d, sign) =>
    beamIntensity(side, T, [lx + beam.dir[0] * 17, ly + beam.dir[1] * 17, lz + sign * d]);
  const i0 = at(0, 1);
  const ih = at(1.2, 1);
  const ir = at(2.4, 1);
  const i2 = at(4.8, 1);
  assert.ok(i0 > ih && ih > ir && ir > i2, 'not a monotonic bell');
  assert.ok(ih / i0 > 0.65 && ih / i0 < 0.9, `half-radius ratio ${(ih / i0).toFixed(3)}`);
  assert.ok(ir / i0 > 0.25 && ir / i0 < 0.5, `radius ratio ${(ir / i0).toFixed(3)}`);
  assert.ok(i2 / i0 < 0.1, `the tail is not soft (${(i2 / i0).toFixed(3)})`);
  assert.ok(Math.abs(at(1.3, 1) - at(1.3, -1)) < 1e-9, 'not symmetric about the axis');
});

// --- the washout limits at 12.6 s ---

test('at 12.6 s under 1% of the final pixels are blown white', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  renderFrame(buf, Math.round(12.6 * FPS));
  let blown = 0;
  for (let i = 0; i < buf.data.length; i += 4) {
    if (buf.data[i] > 245 && buf.data[i + 1] > 245 && buf.data[i + 2] > 245) blown++;
  }
  const frac = blown / (WIDTH * HEIGHT);
  assert.ok(frac < 0.01, `${(100 * frac).toFixed(2)}% of pixels are all-white`);
});

test('three successive frames at 12.6 s change smoothly and are not identical', () => {
  const f0 = Math.round(12.6 * FPS);
  const bufs = [f0 - 1, f0, f0 + 1].map((f) => {
    const b = createBuffer(WIDTH, HEIGHT);
    renderFrame(b, f);
    return b;
  });
  const d01 = meanDelta(bufs[0], bufs[1]);
  const d12 = meanDelta(bufs[1], bufs[2]);
  assert.ok(d01 > 0.01 && d12 > 0.01, 'successive frames are identical');
  assert.ok(d01 < 10 && d12 < 10, `successive frames jump too far (${d01}, ${d12})`);
});

test('at frame 757 the beam leaves the far bridge geometry readable', () => {
  const frame = 757;
  const buf = createBuffer(WIDTH, HEIGHT);
  renderFrame(buf, frame);
  const cam = cameraAt(frame, WIDTH, HEIGHT);
  // Points on the far side of the bridge (far truss, deck edge) that the
  // beam's screen area covers at this frame. None may be washed to white by
  // the beam: the geometry has to stay readable through the mist.
  const pts = [
    [137.4, 32.2, 2.6],
    [133.0, 33.5, 2.6],
    [128.0, 35.5, 2.6],
    [136.0, 31.8, 2.4],
  ];
  let checked = 0;
  for (const p of pts) {
    const q = project(cam, p);
    if (!q) continue;
    const x = Math.round(q.x);
    const y = Math.round(q.y);
    if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) continue;
    checked++;
    const i = (y * WIDTH + x) * 4;
    const blown =
      buf.data[i] > 245 && buf.data[i + 1] > 245 && buf.data[i + 2] > 245;
    assert.ok(!blown, `the beam washes out far bridge geometry at ${p}`);
  }
  assert.ok(checked >= 2, 'no far bridge points projected for the check');
});