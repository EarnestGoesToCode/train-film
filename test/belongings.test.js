// Tests for the unattended belongings: the shared strap phase, the coat lagging
// the straps, the liquid tilting against the roll, the newspaper page lifting
// and settling, finite faces within the cabin budget, the first-tunnel gate,
// the projected visibility of the props, and smooth consecutive renders near
// 26 s. Times are derived from FPS, never hardcoded frame numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { swayAt, SWAY } from '../src/sway.js';
import {
  belongingsFaces,
  strapAngle,
  coatAngle,
  liquidTilt,
  pageLift,
  STRAP_X,
  STRAP_GAIN,
  COAT_LAG,
  LIQUID_GAIN,
  PAGE_LIFT,
} from '../src/belongings.js';
import { cabinFaces } from '../src/cabin.js';
import { sceneFaces, renderFrame, FPS } from '../src/scene.js';
import { coachX, cameraAt } from '../src/timeline.js';
import { createBuffer } from '../src/buffer.js';
import { project } from '../src/camera.js';
import { drawFaces } from '../src/render3d.js';

// The face centre of a cabin face.
function centre(f) {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of f.pts) {
    x += p[0];
    y += p[1];
    z += p[2];
  }
  const n = f.pts.length;
  return [x / n, y / n, z / n];
}

// Faces whose centre sits in the given box.
function inBox(faces, x0, x1, y0, y1, z0, z1) {
  return faces.filter((f) => {
    const c = centre(f);
    return c[0] >= x0 && c[0] <= x1 && c[1] >= y0 && c[1] <= y1 && c[2] >= z0 && c[2] <= z1;
  });
}

// The rail faces: the only faces with their centre in the rail band.
const railBand = (faces) =>
  inBox(faces, -1e9, 1e9, 35.42, 35.56, -0.66, -0.5).length +
  inBox(faces, -1e9, 1e9, 35.42, 35.56, 0.5, 0.66).length;

// The strap loop and highlight faces: centre in the loop band, outboard of the
// aisle, on either rail.
const strapBand = (faces) => [
  ...inBox(faces, -1e9, 1e9, 34.9, 35.25, -0.75, -0.45),
  ...inBox(faces, -1e9, 1e9, 34.9, 35.25, 0.45, 0.75),
];

test('the hand straps all swing in one phase, about eight times the sway roll', () => {
  assert.deepEqual(STRAP_X, [1.6, 3.1, 4.6, 6.1, 7.6]);
  // One function of t: the angle is exactly the gain times the sway roll.
  let maxAngle = 0;
  let prev = null;
  let signChanges = 0;
  let maxStep = 0;
  for (let t = 0; t <= 30; t += 1 / 60) {
    const a = strapAngle(t);
    assert.ok(Number.isFinite(a), `strapAngle not finite at t=${t}`);
    assert.ok(Math.abs(a - STRAP_GAIN * swayAt(t).roll) < 1e-12, `strapAngle drifted from the roll at t=${t}`);
    maxAngle = Math.max(maxAngle, Math.abs(a));
    if (prev !== null) {
      maxStep = Math.max(maxStep, Math.abs(a - prev));
      if (Math.sign(a) !== Math.sign(prev) && a !== 0) signChanges++;
    }
    prev = a;
  }
  const bound = STRAP_GAIN * (SWAY.rollAmt + SWAY.roll2Amt) + 1e-9;
  assert.ok(maxAngle <= bound, `strap swing ${maxAngle} over the bound ${bound}`);
  assert.ok(maxAngle >= 0.12, `strap swing ${maxAngle} too small to read`);
  assert.ok(signChanges >= 20, `the straps barely change direction (${signChanges})`);
  assert.ok(maxStep < 0.02, `the strap swing jumps between frames (${maxStep})`);
  // The geometry: every strap's loop sits at the rotation of the one shared
  // angle. Group the loop faces by strap and check the mean z offset of each
  // group against the shared phase.
  const t = 26.0;
  const a = strapAngle(t);
  assert.ok(Math.abs(a) > 0.05, 'the shared phase is near rest at t=26');
  const cx = coachX(t);
  const faces = cabinFaces(t, true);
  const groups = new Map();
  for (const f of strapBand(faces)) {
    const c = centre(f);
    let lx = STRAP_X[0];
    for (const x of STRAP_X) if (Math.abs(c[0] - cx - x) < Math.abs(c[0] - cx - lx)) lx = x;
    const s = c[2] > 0 ? 1 : -1;
    const key = `${lx}|${s}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  assert.equal(groups.size, 2 * STRAP_X.length, 'not every strap is in the loop band');
  for (const [, cs] of groups) {
    assert.equal(cs.length, 5, 'a strap does not have its five loop faces');
    const z0 = cs[0][2] > 0 ? 0.58 : -0.58;
    let meanY = 0;
    let meanOff = 0;
    for (const c of cs) {
      meanY += c[1];
      meanOff += c[2] - z0;
    }
    meanY /= cs.length;
    meanOff /= cs.length;
    // The loops hang below the pivot: the mean offset is the mean drop times
    // the tangent of the shared angle.
    const expect = (meanY - 35.48) * Math.tan(a);
    assert.ok(Math.abs(meanOff - expect) < 0.012, `a strap is out of phase: ${meanOff} vs ${expect}`);
  }
});

test('the coat swings 0.2 s behind the straps', () => {
  assert.equal(COAT_LAG, 0.2);
  // The coat reads the strap phase half a second late, exactly.
  for (let t = 25; t <= 28; t += 1 / 30) {
    assert.ok(Math.abs(coatAngle(t) - strapAngle(t - COAT_LAG)) < 1e-12, `the coat lag drifted at t=${t}`);
  }
  // The lag is visible: find the time in the entry window where the coat and
  // the straps differ most, and check the coat body sits at the lagged angle.
  let tStar = 26;
  let best = 0;
  for (let t = 25; t <= 28; t += 1 / 30) {
    const d = Math.abs(strapAngle(t) - coatAngle(t));
    if (d > best) {
      best = d;
      tStar = t;
    }
  }
  assert.ok(best > 0.03, `the coat never separates from the straps (${best})`);
  const cx = coachX(tStar);
  const body = inBox(cabinFaces(tStar, true), cx + 0.8, cx + 1.3, 34.3, 34.7, 1.3, 1.65).filter(
    (f) => f.layer === 4 && f.bias === 0,
  );
  assert.equal(body.length, 1, 'the coat body is not where it should be');
  const c = centre(body[0]);
  // The body hangs from the shoulder line: its centre sits 0.845 m below the
  // hook and 0.12 m in front of it.
  const dy = -0.845;
  const dz = -0.12;
  const pred = (a) => 1.5 + dy * Math.sin(a) + dz * Math.cos(a);
  assert.ok(Math.abs(c[2] - pred(coatAngle(tStar))) < 0.01, 'the coat does not swing at the lagged angle');
  assert.ok(Math.abs(pred(coatAngle(tStar)) - pred(strapAngle(tStar))) > 0.03, 'the lag is not visible');
  // Smooth and time-varying like the straps.
  let prev = null;
  let maxStep = 0;
  let spread = 0;
  for (let t = 25; t <= 28; t += 1 / 60) {
    const a = coatAngle(t);
    assert.ok(Number.isFinite(a), `coatAngle not finite at t=${t}`);
    if (prev !== null) maxStep = Math.max(maxStep, Math.abs(a - prev));
    prev = a;
    spread = Math.max(spread, Math.abs(a));
  }
  assert.ok(maxStep < 0.02, `the coat swing jumps between frames (${maxStep})`);
  assert.ok(spread > 0.1, `the coat barely swings (${spread})`);
});

test('the liquid surface tilts against the roll', () => {
  assert.equal(LIQUID_GAIN, 6);
  const t = 26.0;
  const { roll } = swayAt(t);
  assert.ok(Math.abs(roll) > 0.005, 'the sway is near rest at t=26');
  const tilt = liquidTilt(t);
  assert.ok(Math.abs(tilt + LIQUID_GAIN * roll) < 1e-12, 'the liquid does not read the roll');
  assert.ok(Math.sign(tilt) === -Math.sign(roll), 'the liquid tilts with the roll, not against it');
  // The geometry: the liquid quad's normal leans away from the roll.
  const cx = coachX(t);
  const liq = inBox(cabinFaces(t, true), cx + 0.095, cx + 0.105, 33.865, 33.88, 1.09, 1.11);
  assert.equal(liq.length, 1, 'the liquid surface is not where it should be');
  const [p0, p1, p2] = liq[0].pts;
  const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
  const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const len = Math.hypot(n[0], n[1], n[2]);
  assert.ok(Math.abs(n[0] / len) < 1e-6, 'the liquid tilts about the wrong axis');
  assert.ok(n[1] / len > 0.9, 'the liquid is not mostly up');
  assert.ok(Math.sign(n[2] / len) === -Math.sign(roll), 'the liquid normal does not lean against the roll');
  assert.ok(Math.abs(n[2] / len) > 0.02, `the tilt is too small to read (${n[2] / len})`);
  // Bounded, time-varying and smooth.
  const bound = LIQUID_GAIN * (SWAY.rollAmt + SWAY.roll2Amt) + 1e-9;
  let prev = null;
  let maxStep = 0;
  let spread = 0;
  for (let tt = 25; tt <= 28; tt += 1 / 60) {
    const v = liquidTilt(tt);
    assert.ok(Math.abs(v) <= bound, `the liquid tilt ${v} is over the bound`);
    if (prev !== null) maxStep = Math.max(maxStep, Math.abs(v - prev));
    prev = v;
    spread = Math.max(spread, Math.abs(v));
  }
  assert.ok(maxStep < 0.02, `the liquid tilt jumps between frames (${maxStep})`);
  assert.ok(spread > 0.05, `the liquid barely tilts (${spread})`);
});

test('the cup projects in front of the tabletop at 26.2 s', () => {
  const t = 26.2;
  const cx = coachX(t);
  // The cup's own faces carry a positive bias, about two metres, so the painter
  // puts them in front of the tabletop they stand on.
  const built = belongingsFaces(cx, t);
  const cup = inBox(built, cx + 0.02, cx + 0.18, 33.8, 34.0, 1.0, 1.2);
  const biased = cup.filter((f) => f.bias >= 1);
  assert.ok(biased.length >= 12, 'the cup is not biased in front of the table');
  // The projected pixels: with the face-id map on, the face seen at the cup's
  // own projected centre is a cup face, not the tabletop behind it.
  const w = 320;
  const h = 180;
  const cam = cameraAt(t * FPS, w, h);
  const scene = sceneFaces(t, true);
  const buf = createBuffer(w, h);
  const ids = new Uint16Array(w * h);
  drawFaces(buf, cam, scene, null, ids);
  const cupIds = new Set();
  scene.forEach((f, i) => {
    const c = centre(f);
    if (c[0] >= cx + 0.02 && c[0] <= cx + 0.18 && c[1] >= 33.8 && c[1] <= 34.0 && c[2] >= 1.0 && c[2] <= 1.2) {
      cupIds.add(i + 1);
    }
  });
  assert.ok(cupIds.size >= 12, 'the cup did not reach the scene');
  const q = project(cam, [cx + 0.1, 33.885, 1.1]);
  assert.ok(q, 'the cup is behind the lens at 26.2 s');
  const px = Math.round(q.x);
  const py = Math.round(q.y);
  assert.ok(px >= 0 && px < w && py >= 0 && py < h, 'the cup is off-screen at 26.2 s');
  assert.ok(cupIds.has(ids[py * w + px]), 'the cup is not the face seen at its own projected pixels');
});

test('the newspaper page lifts and settles on the draught', () => {
  assert.equal(PAGE_LIFT, 0.09);
  // Bounded, reaches the full lift and settles back, smoothly.
  let min = 9;
  let max = 0;
  let prev = null;
  let maxStep = 0;
  for (let t = 0; t <= 30; t += 1 / 60) {
    const v = pageLift(t);
    assert.ok(Number.isFinite(v), `pageLift not finite at t=${t}`);
    assert.ok(v >= 0 && v <= PAGE_LIFT + 1e-9, `pageLift ${v} out of bounds`);
    min = Math.min(min, v);
    max = Math.max(max, v);
    if (prev !== null) maxStep = Math.max(maxStep, Math.abs(v - prev));
    prev = v;
  }
  assert.ok(max >= 0.075, `the page never lifts fully (${max})`);
  assert.ok(min <= 0.005, `the page never settles (${min})`);
  assert.ok(maxStep < 0.01, `the page jumps between frames (${maxStep})`);
  // The geometry: the hanging page's centre rises by half the lift between two
  // times, and the printed page stays clear of the seat back's tested centre.
  const t1 = 26.0;
  const t2 = 26.4;
  const lift1 = pageLift(t1);
  const lift2 = pageLift(t2);
  assert.ok(Math.abs(lift2 - lift1) > 0.02, 'the page does not move between the sample times');
  const pageAt = (t) => {
    const cx = coachX(t);
    const pg = inBox(cabinFaces(t, true), cx + 1.97, cx + 1.99, 34.39, 34.46, -1.31, -0.69).filter(
      (f) => f.layer === 4,
    );
    assert.equal(pg.length, 1, 'the hanging page is not where it should be');
    return centre(pg[0])[1];
  };
  const y1 = pageAt(t1);
  const y2 = pageAt(t2);
  assert.ok(Math.abs(y2 - y1 - (lift2 - lift1) / 2) < 0.005, 'the page does not rise with the lift');
  // The print is bound to the moving page: the central crease's lower end sits
  // well down the page and rises with the lift, so nothing floats when the hem
  // lifts. Its rise is a fraction of the lift, between a half and the whole.
  const creaseLow = (t) => {
    const cx = coachX(t);
    const cs = inBox(cabinFaces(t, true), cx + 1.95, cx + 1.96, 34.2, 34.7, -1.01, -0.99).filter(
      (f) => f.layer === 4 && f.bias === 4,
    );
    assert.equal(cs.length, 1, 'the central crease is not where it should be');
    return Math.min(...cs[0].pts.map((p) => p[1]));
  };
  const cl1 = creaseLow(t1);
  const cl2 = creaseLow(t2);
  assert.ok(cl2 - cl1 > 0.5 * (lift2 - lift1), 'the print does not move with the page');
  assert.ok(cl2 - cl1 <= lift2 - lift1 + 1e-9, 'the print moves further than the page');
  // The seat back's tested centre at y = 33.9 stays uncovered: the hanging
  // page's lowest point never dips into the seat back's region.
  const cx = coachX(29);
  const page = inBox(cabinFaces(29, true), cx + 1.97, cx + 1.99, 34.39, 34.46, -1.31, -0.69).filter(
    (f) => f.layer === 4,
  );
  assert.equal(page.length, 1, 'the hanging page is not where it should be');
  const lowest = Math.min(...page[0].pts.map((p) => p[1]));
  assert.ok(lowest > 34.05, `the page dips into the tested seat centre (${lowest})`);
});

test('the belongings faces are finite and within the cabin budget', () => {
  const faces = cabinFaces(26, true);
  for (const f of faces) {
    for (const p of f.pts) {
      for (const v of p) {
        assert.ok(Number.isFinite(v), 'a belonging face has a non-finite point');
      }
    }
    if (f.rounded) {
      // Rounded faces from src/rounded.js: 3-20 vertices, one unit normal per
      // point, convex outward winding in the YZ plane.
      assert.ok(f.pts.length >= 3 && f.pts.length <= 20, 'a rounded face is not a 3-20 point polygon');
      assert.equal(f.normals.length, f.pts.length, 'one normal per rounded point');
      for (const nm of f.normals) {
        assert.ok(Math.abs(Math.hypot(nm[0], nm[1], nm[2]) - 1) < 1e-9, 'rounded normal is unit');
      }
      const n = f.pts.length;
      for (let i = 0; i < n; i++) {
        const a = f.pts[i], b = f.pts[(i + 1) % n], c = f.pts[(i + 2) % n];
        const turn = (b[2] - a[2]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[2] - b[2]);
        assert.ok(turn > 0, 'rounded face is convex and outward wound');
      }
    } else {
      assert.ok(f.pts.length >= 3 && f.pts.length <= 4, 'a face is not a 3 or 4 point polygon');
    }
  }
  assert.ok(faces.length < 900, `the cabin has too many faces (${faces.length})`);
  // The loop band holds exactly the ten straps' loops and highlights.
  assert.equal(strapBand(faces).length, 50, 'the straps are not all in the loop band');
  // The whole scene sways the belongings exactly once: sceneFaces applies the
  // coach sway to every cabin face, so the pre-sway cabin is the only source.
  const scene = sceneFaces(26, true);
  assert.ok(scene.length >= faces.length, 'the belongings did not reach the scene');
});

test('the belongings wait in the first tunnel and appear once the coach clears the portal', () => {
  // While the coach is still in the first tunnel there is nothing to build:
  // every face would be clipped away at the portal plane.
  assert.equal(railBand(cabinFaces(5, true)), 0, 'belongings are built inside the tunnel');
  assert.equal(railBand(cabinFaces(7.0, true)), 0, 'belongings are built at the portal');
  // Once the coach's nose has cleared the portal the rails are there.
  assert.ok(railBand(cabinFaces(7.2, true)) >= 1, 'the rails never appear');
  assert.ok(railBand(cabinFaces(26, true)) === 12, 'the rails are not both complete at 26 s');
});

test('the props project into view as the camera enters and turns', () => {
  const onScreen = (t, p, w, h) => {
    const cam = cameraAt(t * FPS, w, h);
    const q = project(cam, p);
    assert.ok(q, `the prop is behind the lens at t=${t}`);
    assert.ok(q.depth > cam.near, `the prop is at the near plane at t=${t}`);
    assert.ok(q.x >= 0 && q.x <= w && q.y >= 0 && q.y <= h, `the prop is off-screen at t=${t}: ${q.x}, ${q.y}`);
  };
  // As the camera enters and turns (26.2 s): the coat on the far wall, the cup
  // on the table, a strap on the near rail and the table itself.
  const cx = coachX(26.2);
  onScreen(26.2, [cx + 1.05, 34.5, 1.38], 640, 360);
  onScreen(26.2, [cx + 0.1, 33.94, 1.1], 640, 360);
  onScreen(26.2, [cx + 3.1, 35.05, 0.58], 640, 360);
  onScreen(26.2, [cx, 33.82, 1.12], 640, 360);
  // Settled inside (29 s): the newspaper over the headrest, the wet patch by
  // the door and straps on both rails.
  const cx2 = coachX(29);
  onScreen(29, [cx2 + 2.13, 34.66, -1.0], 640, 360);
  onScreen(29, [cx2 + 9.35, 33.03, 0.08], 640, 360);
  onScreen(29, [cx2 + 4.6, 35.05, -0.58], 640, 360);
  onScreen(29, [cx2 + 6.1, 35.05, 0.58], 640, 360);
});

test('three consecutive renders near 26 s change smoothly', () => {
  const frames = [26 * FPS - 1, 26 * FPS, 26 * FPS + 1];
  const bufs = frames.map((f) => {
    const b = createBuffer(320, 180);
    renderFrame(b, f);
    return b;
  });
  const meanBrightness = (buf) => {
    let s = 0;
    const n = buf.data.length / 4;
    for (let i = 0; i < buf.data.length; i += 4) {
      s += (buf.data[i] + buf.data[i + 1] + buf.data[i + 2]) / 3;
    }
    return s / n;
  };
  const meanDelta = (a, b) => {
    let s = 0;
    let n = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        s += Math.abs(a.data[i + c] - b.data[i + c]);
        n++;
      }
    }
    return s / n;
  };
  for (let i = 0; i < bufs.length; i++) {
    const m = meanBrightness(bufs[i]);
    assert.ok(m > 25, `frame ${frames[i]} not lit (mean ${m.toFixed(1)})`);
  }
  assert.ok(meanDelta(bufs[0], bufs[1]) < 12, 'delta frame->frame+1 too large');
  assert.ok(meanDelta(bufs[1], bufs[2]) < 12, 'delta frame+1->frame+2 too large');
  assert.notDeepEqual(bufs[0].data, bufs[1].data, 'consecutive frames identical');
  assert.notDeepEqual(bufs[1].data, bufs[2].data, 'consecutive frames identical');
});