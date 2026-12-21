// Tests for the furnished carriage: the sway and its bounds, the shell and the
// furniture moving together, the tube flicker, the moonlight strobe and the
// tunnel blackout, the seat/aisle contrast at 29 s, and smoothness over three
// consecutive frames near 27.8 s. Times are derived from FPS, never hardcoded
// frame numbers (the one exception is the frame list of the smoothness test,
// which is written in seconds and converted).
import test from 'node:test';
import assert from 'node:assert/strict';
import { swayAt, coachSway, swayPoint, SWAY } from '../src/sway.js';
import {
  cabinFaces,
  stripFlicker,
  strobeAt,
  strobeBandAt,
  SEAT_TOP,
  ROWS,
  AISLE_HALF,
} from '../src/cabin.js';
import { sceneFaces, renderFrame, FPS } from '../src/scene.js';
import { coachX, cameraAt } from '../src/timeline.js';
import { createBuffer } from '../src/buffer.js';
import { project } from '../src/camera.js';
import { faceCentre } from '../src/mesh.js';

// Mean brightness (0..255) of a buffer, over the RGB channels.
function meanBrightness(buf) {
  let s = 0;
  const n = buf.data.length / 4;
  for (let i = 0; i < buf.data.length; i += 4) {
    s += (buf.data[i] + buf.data[i + 1] + buf.data[i + 2]) / 3;
  }
  return s / n;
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

test('the sway is bounded and rolls at 0.57 Hz with a 2.3 Hz lift', () => {
  const s0 = swayAt(0);
  assert.equal(typeof s0.roll, 'number');
  assert.equal(typeof s0.lift, 'number');
  let maxRoll = 0;
  let maxLift = 0;
  let rollUp = 0;
  let liftUp = 0;
  let prev = s0;
  for (let t = 0.005; t <= 10.0001; t += 0.005) {
    const s = swayAt(t);
    assert.ok(Number.isFinite(s.roll) && Number.isFinite(s.lift), `sway not finite at t=${t}`);
    maxRoll = Math.max(maxRoll, Math.abs(s.roll));
    maxLift = Math.max(maxLift, Math.abs(s.lift));
    if (prev.roll < 0 && s.roll >= 0) rollUp++;
    if (prev.lift < 0 && s.lift >= 0) liftUp++;
    prev = s;
  }
  // The roll is ~0.018 rad plus a small secondary; the lift ~0.012 m.
  assert.ok(maxRoll <= SWAY.rollAmt + SWAY.roll2Amt + 1e-9, `maxRoll ${maxRoll} over bounds`);
  assert.ok(maxRoll >= 0.015, `maxRoll ${maxRoll} too small`);
  assert.ok(maxLift <= SWAY.liftAmt + 1e-9, `maxLift ${maxLift} over bounds`);
  assert.ok(maxLift >= 0.01, `maxLift ${maxLift} too small`);
  // 0.57 Hz over 10 s is 5.7 cycles: five or six upward crossings.
  assert.ok(rollUp >= 4 && rollUp <= 7, `roll upward crossings ${rollUp}`);
  // 2.3 Hz over 10 s is 23 cycles.
  assert.ok(liftUp >= 21 && liftUp <= 25, `lift upward crossings ${liftUp}`);
});

test('the coach shell and the cabin furniture move together', () => {
  const t = 26;
  const cx = coachX(t);
  const s = coachSway(cx, t);
  const { roll, lift } = swayAt(t);
  assert.ok(Math.abs(roll) > 0.005 && Math.abs(lift) > 0.005, 'sway is near rest at t=26');
  const faces = sceneFaces(t, true);
  const centres = faces.map(faceCentre);
  const near = (a, b) =>
    Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9 && Math.abs(a[2] - b[2]) < 1e-9;
  // The seat top of the row at lx = 2.5 (the -Z side) and the sill top of the
  // same coach, both before the sway: each must appear after it, and neither
  // may sit at its pre-sway position any more.
  const seatTop = swayPoint([cx + 2.5, SEAT_TOP, -1.0], s);
  const sillTop = swayPoint([cx, 33, 0], s);
  assert.ok(centres.some((c) => near(c, seatTop)), 'the seat did not move with the sway');
  assert.ok(centres.some((c) => near(c, sillTop)), 'the shell did not move with the sway');
  assert.ok(!centres.some((c) => near(c, [cx + 2.5, SEAT_TOP, -1.0])), 'the seat stayed put');
  assert.ok(!centres.some((c) => near(c, [cx, 33, 0])), 'the shell stayed put');
});

test('the seat rows, aisle and seat top are where the ticket says', () => {
  assert.deepEqual(ROWS, [-7.5, -5, -2.5, 2.5, 5, 7.5]);
  assert.ok(Math.abs(AISLE_HALF - 0.55) < 0.05, `aisle half-width ${AISLE_HALF}`);
  assert.equal(SEAT_TOP, 33.48);
  // The whole cabin is a modest face count: no excessive geometry.
  assert.ok(cabinFaces(26, true).length < 900, 'the cabin has too many faces');
});

test('one tube runs dimmer and the flicker varies', () => {
  const f = stripFlicker(26.4);
  assert.ok(f.main > 0.9 && f.main < 1.1, `main flicker ${f.main} out of range`);
  assert.ok(f.dim < f.main * 0.95, 'the dim tube is not visibly dimmer');
  let dimMin = 1;
  let dimMax = 0;
  let mainMin = 1;
  let mainMax = 0;
  let spread = 0;
  let prev = stripFlicker(25);
  for (let t = 25; t <= 27.5; t += 1 / 60) {
    const g = stripFlicker(t);
    assert.ok(g.dim < g.main * 0.95, `dim tube not dimmer at t=${t}`);
    dimMin = Math.min(dimMin, g.dim);
    dimMax = Math.max(dimMax, g.dim);
    mainMin = Math.min(mainMin, g.main);
    mainMax = Math.max(mainMax, g.main);
    // The buzz makes consecutive samples differ.
    spread = Math.max(spread, Math.abs(g.dim - prev.dim));
    prev = g;
  }
  assert.ok(dimMax - dimMin > 0.03, `the dim tube does not flicker (${dimMin}..${dimMax})`);
  assert.ok(mainMax - mainMin > 0.02, `the overall flicker is too gentle (${mainMin}..${mainMax})`);
  assert.ok(spread > 0.004, `consecutive samples do not differ (buzz missing, ${spread})`);
});

test('the moonlight bands sweep with the coach and stop at 28 s', () => {
  // The pattern is fixed in the world at the truss bay pitch of 12 m, centred
  // on the gap between the uprights.
  for (const x of [137.3, 366, 402.9]) {
    assert.ok(
      Math.abs(strobeBandAt(x + 12) - strobeBandAt(x)) < 1e-9,
      `the band is not periodic at x=${x}`,
    );
  }
  assert.ok(strobeBandAt(366) > 0.9, 'the band is not centred on the gap');
  assert.ok(strobeBandAt(360) < 0.1, 'the band leaks onto the upright');
  // The amplitude is on while the train runs and gone by 28 s.
  assert.ok(strobeAt(26) > 0.9 && strobeAt(26.5) > 0.9, 'the strobe is off too early');
  assert.equal(strobeAt(28), 0, 'the strobe is not zero at 28 s');
  assert.equal(strobeAt(29), 0, 'the strobe is not zero at 29 s');
  // Smooth: no jump between consecutive samples.
  let prev = strobeAt(22);
  for (let t = 22 + 1 / 60; t <= 28.5; t += 1 / 60) {
    const a = strobeAt(t);
    assert.ok(Math.abs(a - prev) < 0.12, `the strobe jumps at t=${t}`);
    prev = a;
  }
  // The sweep: the tint on the seat at lx = 2.5 changes as the coach runs,
  // because the band is tied to coachX(t) modulo 12 m.
  const tint = (t) => strobeAt(t) * strobeBandAt(coachX(t) + 2.5);
  const t1 = 26.35;
  const t2 = 26.5;
  assert.ok(tint(t1) > 0.9, `the seat is not on the band at t=${t1}`);
  assert.ok(Math.abs(tint(t1) - tint(t2)) > 0.1, 'the bands do not sweep across the seat');
});

test('the windows are cold blue before the tunnel and near black by 28.7 s', () => {
  const paneAt = (t) => {
    const pane = cabinFaces(t, true).find((f) => f.night);
    assert.ok(pane, 'no night panes');
    return pane.colour;
  };
  const before = paneAt(26);
  assert.ok(before[2] - before[0] > 20, `the glass is not clearly cold blue: ${before}`);
  const after = paneAt(29);
  assert.ok(Math.max(after[0], after[1], after[2]) < 8, `the windows are not near black: ${after}`);
});

test('the seats and the dark aisle read apart at 29 s', () => {
  const frame = 29 * FPS;
  const buf = createBuffer(320, 180);
  renderFrame(buf, frame);
  const cam = cameraAt(frame, 320, 180);
  const cx = coachX(29);
  // Mean RGB of a 5x5 patch around the projection of a world point.
  const patch = (p) => {
    const pr = project(cam, p);
    assert.ok(pr, 'the sample point is behind the lens');
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const px = Math.round(pr.x) + dx;
        const py = Math.round(pr.y) + dy;
        if (px < 0 || py < 0 || px >= 320 || py >= 180) continue;
        const i = (py * 320 + px) * 4;
        r += buf.data[i];
        g += buf.data[i + 1];
        b += buf.data[i + 2];
        n++;
      }
    }
    assert.ok(n > 0, 'the sample point is off-screen');
    return [(r / n), (g / n), (b / n)];
  };
  // The seat back facing the aisle, and the dark aisle runner.
  const seat = patch([cx + 2.02, 33.9, -1.0]);
  const aisle = patch([cx + 4, 33.03, 0]);
  const seatLum = (seat[0] + seat[1] + seat[2]) / 3;
  const aisleLum = (aisle[0] + aisle[1] + aisle[2]) / 3;
  assert.ok(seatLum - aisleLum > 12, `seat ${seatLum.toFixed(1)} vs aisle ${aisleLum.toFixed(1)}`);
  assert.ok(seat[1] - aisle[1] > 12, 'the seat does not read warmer than the aisle');
});

test('the seat backs read framed blue-green with the aisle edges clear at 29 s', () => {
  const frame = 29 * FPS;
  // 640 wide so the 0.036 m gold lines are ~2.5 px and their patches read.
  const buf = createBuffer(640, 360);
  renderFrame(buf, frame);
  const cam = cameraAt(frame, 640, 360);
  const cx = coachX(29);
  // Mean RGB of a 5x5 patch around the projection of a world point.
  const patch = (p) => {
    const pr = project(cam, p);
    assert.ok(pr, 'the sample point is behind the lens');
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const px = Math.round(pr.x) + dx;
        const py = Math.round(pr.y) + dy;
        if (px < 0 || py < 0 || px >= 640 || py >= 360) continue;
        const i = (py * 640 + px) * 4;
        r += buf.data[i];
        g += buf.data[i + 1];
        b += buf.data[i + 2];
        n++;
      }
    }
    assert.ok(n > 0, 'the sample point is off-screen');
    return [(r / n), (g / n), (b / n)];
  };
  const lum = (c) => (c[0] + c[1] + c[2]) / 3;
  // The lighter inset panel on the -X back face, and the darker outer frame
  // beside it: the panel must read blue-green and the frame sit well under it.
  const panel = patch([cx + 2.02, 33.9, -1.0]);
  const border = patch([cx + 2.02, 34.0, -1.4]);
  assert.ok(panel[2] - panel[0] >= 20, `the panel is not blue over red: ${panel}`);
  assert.ok(panel[1] - panel[0] >= 20, `the panel is not green over red: ${panel}`);
  assert.ok(lum(panel) - lum(border) >= 18, `border ${lum(border)} vs panel ${lum(panel)}`);
  // The gold border lines stay visible past a seat row, not under a shadow.
  const gold = patch([cx + 5, 33.021, -0.585]);
  assert.ok(gold[0] > 140, `the aisle edge is still covered: ${gold}`);
});

test('three consecutive frames near 27.8 s change smoothly', () => {
  const frames = [27.8 * FPS - 1, 27.8 * FPS, 27.8 * FPS + 1];
  const bufs = frames.map((f) => {
    const b = createBuffer(320, 180);
    renderFrame(b, f);
    return b;
  });
  for (let i = 0; i < bufs.length; i++) {
    const m = meanBrightness(bufs[i]);
    assert.ok(m > 40, `frame ${frames[i]} cabin not lit (mean ${m.toFixed(1)})`);
  }
  assert.ok(meanDelta(bufs[0], bufs[1]) < 12, 'delta frame->frame+1 too large');
  assert.ok(meanDelta(bufs[1], bufs[2]) < 12, 'delta frame+1->frame+2 too large');
  assert.notDeepEqual(bufs[0].data, bufs[1].data, 'consecutive frames identical');
  assert.notDeepEqual(bufs[1].data, bufs[2].data, 'consecutive frames identical');
});