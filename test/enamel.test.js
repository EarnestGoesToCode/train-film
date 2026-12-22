// Tests for the train's enamel and steel shading (T-026). The curved sections
// of the real trainFaces at 13 s carry smooth per-point normals and a surface
// callback: the rolled roof shoulders are six-span arcs, the wheels are 24-sided
// circular discs, the headlamp is a recessed layered circular bezel at the beam
// origin and the nose is rounded. The enamel and steel surfaces respond to view
// and normal (a grazing highlight), to height (a cold sky lift) and to their
// anchor (the streak rides with the car). The wall bands tile the wall with the
// body midtone exact and a cold lift at the top. Three adjacent frames around
// 13 s change smoothly, and a 720p frame stays under the 2 s budget. Times are
// derived from FPS, never hardcoded frame numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuffer } from '../src/buffer.js';
import { renderFrame } from '../src/scene.js';
import { cameraAt, noseX, coachX } from '../src/timeline.js';
import { FPS } from '../src/film.js';
import { trainFaces } from '../src/train.js';
import { wallBands, bandedWall, enamelSurface, steelSurface } from '../src/enamel.js';

// The body geometry, identical to src/train.js.
const HALF_W = 1.6;
const FLOOR = 33;
const CEIL = 35.85;
const BODY = [31, 54, 79];

// The moment under test: 13 s, frame 780.
const T = 13;
const FRAME = T * FPS;

// A stable key for a normal vector, so distinct directions can be counted.
function normalKey(n) {
  return n.map((v) => Math.round(v * 1000) / 1000).join(',');
}

// True when every point of the face shares the same coordinate on `axis`
// (0 = x, 1 = y, 2 = z): a flat disc facing that axis.
function isFlatOnAxis(face, axis) {
  const v = face.pts[0][axis];
  return face.pts.every((p) => Math.abs(p[axis] - v) < 1e-9);
}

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

// --- the curved sections of the real train ---

test('the rolled roof shoulders are smooth six-span arcs', () => {
  const faces = trainFaces(T);
  // The shoulder band: from the ceiling up and inward over the roof edge.
  const shoulder = faces.filter(
    (f) =>
      f.normals &&
      f.pts.every(
        (p) =>
          p[1] >= CEIL - 0.01 &&
          p[1] <= CEIL + 0.51 &&
          p[2] >= -HALF_W - 0.01 &&
          p[2] <= -HALF_W + 0.26,
      ),
  );
  assert.ok(shoulder.length >= 6, `only ${shoulder.length} shoulder arc faces`);
  // Each rolled shoulder is one whole arc of six spans.
  assert.equal(shoulder.length % 6, 0, 'shoulder faces are not a multiple of six spans');
  // The arc curves: at least six distinct smooth normals across the roll.
  const distinct = new Set(shoulder.flatMap((f) => f.normals.map(normalKey)));
  assert.ok(distinct.size >= 6, `the shoulder is flat: only ${distinct.size} distinct normals`);
  // Every smooth face carries a surface callback.
  for (const f of shoulder) {
    assert.equal(typeof f.surface, 'function', 'a shoulder arc has no surface');
  }
});

test('the wheels are 24-sided circular discs', () => {
  const faces = trainFaces(T);
  // A wheel disc: flat on z (facing the near camera) with 24 points.
  const discs = faces.filter((f) => f.pts.length === 24 && isFlatOnAxis(f, 2));
  assert.ok(discs.length >= 20, `only ${discs.length} 24-sided wheel discs`);
  // Each is a real circle: every point the same distance from its centre.
  for (const f of discs) {
    let cx = 0;
    let cy = 0;
    for (const p of f.pts) {
      cx += p[0];
      cy += p[1];
    }
    cx /= f.pts.length;
    cy /= f.pts.length;
    const r0 = Math.hypot(f.pts[0][0] - cx, f.pts[0][1] - cy);
    for (const p of f.pts) {
      const r = Math.hypot(p[0] - cx, p[1] - cy);
      assert.ok(Math.abs(r - r0) < 1e-6, 'a wheel disc is not circular');
    }
  }
});

test('the headlamp is a recessed layered circular bezel at the beam origin', () => {
  const faces = trainFaces(T);
  const nx = noseX(T);
  // The bezel layers: flat on x (facing +X, the beam direction), 24 points,
  // stacked just proud of the nose around the beam origin (y 33.9, z 0).
  const bezel = faces.filter(
    (f) =>
      f.pts.length === 24 &&
      isFlatOnAxis(f, 0) &&
      f.pts[0][0] >= nx - 0.01 &&
      f.pts[0][0] <= nx + 0.05,
  );
  assert.ok(bezel.length >= 4, `only ${bezel.length} bezel layers at the nose`);
  // Layered: the layers sit at increasing x, a touch proud of one another.
  const xs = [...new Set(bezel.map((f) => f.pts[0][0]))].sort((a, b) => a - b);
  assert.ok(xs.length >= 3, `the bezel is not layered: ${xs.length} depths`);
  // The innermost lamp is emissive.
  const lit = bezel.filter((f) => f.emissive);
  assert.ok(lit.length >= 1, 'the headlamp is not emissive');
  // Circular: every layer is a circle about the beam origin.
  for (const f of bezel) {
    let cy = 0;
    let cz = 0;
    for (const p of f.pts) {
      cy += p[1];
      cz += p[2];
    }
    cy /= f.pts.length;
    cz /= f.pts.length;
    const r0 = Math.hypot(f.pts[0][1] - cy, f.pts[0][2] - cz);
    for (const p of f.pts) {
      const r = Math.hypot(p[1] - cy, p[2] - cz);
      assert.ok(Math.abs(r - r0) < 1e-6, 'a bezel layer is not circular');
    }
  }
});

test('the nose is rounded with smooth enamel normals', () => {
  const faces = trainFaces(T);
  const nx = noseX(T);
  // The nose round: smooth faces at the leading edge, from the nose front
  // (normal +X) around to the side (normal -Z), over the body height.
  const nose = faces.filter(
    (f) =>
      f.normals &&
      f.pts.every(
        (p) => p[0] >= nx - 0.4 && p[0] <= nx + 0.01 && p[1] >= FLOOR - 0.01 && p[1] <= 35.21,
      ),
  );
  assert.ok(nose.length >= 6, `only ${nose.length} nose round faces`);
  const distinct = new Set(nose.flatMap((f) => f.normals.map(normalKey)));
  assert.ok(distinct.size >= 6, `the nose is flat: only ${distinct.size} distinct normals`);
  // It turns from facing +X to facing -Z: one normal mostly +X, one mostly -Z.
  const hasFront = nose.some((f) => f.normals.some((n) => n[0] > 0.9 && Math.abs(n[2]) < 0.2));
  const hasSide = nose.some((f) => f.normals.some((n) => n[2] < -0.9 && Math.abs(n[0]) < 0.2));
  assert.ok(hasFront && hasSide, 'the nose does not round from front to side');
  for (const f of nose) {
    assert.equal(typeof f.surface, 'function', 'a nose round has no surface');
  }
});

test('no original square corners survive at 13 s', () => {
  const faces = trainFaces(T);
  const nx = noseX(T);
  // The nose used to end in a square vertex at (nx, *, -HALF_W) and the cab
  // roof in one at (36.4, *, -1.1); the trims and the rolls must leave none.
  let noseCorner = 0;
  let cabCorner = 0;
  for (const f of faces) {
    for (const p of f.pts) {
      if (Math.abs(p[0] - nx) < 1e-6 && Math.abs(p[2] + HALF_W) < 1e-6) noseCorner++;
      if (Math.abs(p[1] - 36.4) < 1e-6 && Math.abs(p[2] + 1.1) < 1e-6) cabCorner++;
    }
  }
  assert.equal(noseCorner, 0, 'a square nose corner vertex survives');
  assert.equal(cabCorner, 0, 'a square cab-roof corner vertex survives');
  // The rolls are present, not the corners deleted: the cab roof's roll turns
  // from the top (normal +Y) down the side (normal -Z), six smooth faces.
  const cab = faces.filter(
    (f) =>
      f.normals &&
      f.pts.every(
        (p) => p[1] >= 36.2 && p[1] <= 36.41 && p[2] >= -1.15 && p[2] <= -0.9,
      ),
  );
  assert.ok(cab.length >= 6, `only ${cab.length} cab roof roll faces`);
  const distinct = new Set(cab.flatMap((f) => f.normals.map(normalKey)));
  assert.ok(distinct.size >= 6, `the cab roof is flat: only ${distinct.size} distinct normals`);
});

// --- the material response ---

test('the enamel and steel surfaces respond to view, normal and anchor', () => {
  // A camera on the near side looking at the body; the surface callback is
  // called as surface(rgb, pos, normal, depth, cam).
  const cam = { pos: [0, 34, -10] };
  const pos = [0, 34, -HALF_W];
  const facing = [0, 0, -1]; // straight at the camera: no grazing highlight
  const edge = [1, 0, 0]; // edge-on to the view: full grazing highlight
  const rgb = [40, 60, 90];

  const enamel = enamelSurface(0);
  const steel = steelSurface(0);

  const eFace = enamel(rgb, pos, facing, 1, cam);
  const eEdge = enamel(rgb, pos, edge, 1, cam);
  const sFace = steel(rgb, pos, facing, 1, cam);
  const sEdge = steel(rgb, pos, edge, 1, cam);

  // A grazing surface is lifted over a facing one, on every channel.
  for (let c = 0; c < 3; c++) {
    assert.ok(eEdge[c] > eFace[c], `enamel grazing lift failed on channel ${c}`);
    assert.ok(sEdge[c] > sFace[c], `steel grazing lift failed on channel ${c}`);
  }
  // The steel highlight is brighter and cooler than the enamel at equal angle.
  for (let c = 0; c < 3; c++) {
    assert.ok(
      sEdge[c] - sFace[c] > eEdge[c] - eFace[c],
      `steel does not lift more than enamel on channel ${c}`,
    );
  }
  // The streak is anchored to the car: translating the car, its origin and the
  // tracking camera together leaves the response unchanged, so the highlight
  // rides with the car rather than staying put in world or screen space.
  const dx = 1.7;
  const camA = { pos: [0, 34, -10] };
  const camB = { pos: [dx, 34, -10] };
  const a = enamelSurface(0)(rgb, [5, 34, -HALF_W], edge, 1, camA);
  const b = enamelSurface(dx)(rgb, [5 + dx, 34, -HALF_W], edge, 1, camB);
  assert.deepEqual(a, b, 'the surface is not anchored to the car origin');
  // Deterministic: the same inputs give the same output.
  assert.deepEqual(enamel(rgb, pos, edge, 1, cam), eEdge, 'the surface is not deterministic');
});

test('the wall bands tile the wall with exact midtone and a cold sky lift', () => {
  const bands = wallBands(BODY, FLOOR, CEIL, 10);
  assert.equal(bands.edges.length, 11, 'wallBands did not return n+1 edges');
  assert.equal(bands.colours.length, 10, 'wallBands did not return n colours');
  assert.ok(Math.abs(bands.edges[0] - FLOOR) < 1e-9, 'the first edge is not the floor');
  assert.ok(Math.abs(bands.edges[10] - CEIL) < 1e-9, 'the last edge is not the ceiling');
  // The middle of the wall keeps the body colour exactly.
  const mid = bands.colours[4];
  assert.deepEqual(mid, BODY, 'the midtone band is not the body colour');
  // Occlusion below the sills darkens the bottom band.
  assert.ok(bands.colours[0][0] < mid[0], 'the bottom band is not occluded');
  // The sky reflection lifts the top band, and it stays blue-dominant.
  const top = bands.colours[9];
  assert.ok(top[2] > mid[2], 'the top band has no sky lift');
  assert.ok(top[2] > top[1] && top[1] > top[0], 'the top band is not blue-dominant');

  // bandedWall tiles [ya, yb] exactly: no gap, no overlap, normal -Z.
  const quads = bandedWall(0, 4, FLOOR, CEIL, -HALF_W, bands);
  let covered = 0;
  for (const q of quads) {
    const ys = q.pts.map((p) => p[1]);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    assert.ok(y0 >= FLOOR - 1e-9 && y1 <= CEIL + 1e-9, 'a band escapes the wall');
    covered += y1 - y0;
    // Winding matches quadZ: the normal points -Z, towards the camera.
    const [p0, p1, p2] = q.pts;
    const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    const nz = e1[0] * e2[1] - e1[1] * e2[0];
    assert.ok(nz < 0, 'a band quad does not face -Z');
  }
  assert.ok(Math.abs(covered - (CEIL - FLOOR)) < 1e-6, 'the bands do not tile the wall');
});

// --- motion and cost ---

test('three adjacent frames around 13 s change smoothly', () => {
  const frames = [FRAME - 1, FRAME, FRAME + 1];
  const bufs = frames.map((f) => {
    const b = createBuffer(320, 180);
    renderFrame(b, f);
    return b;
  });
  for (let i = 0; i < bufs.length; i++) {
    const m = meanBrightness(bufs[i]);
    assert.ok(m > 30, `frame ${frames[i]} is too dark (mean ${m.toFixed(1)})`);
  }
  assert.ok(meanDelta(bufs[0], bufs[1]) < 12, 'delta frame->frame+1 too large');
  assert.ok(meanDelta(bufs[1], bufs[2]) < 12, 'delta frame+1->frame+2 too large');
  assert.notDeepEqual(bufs[0].data, bufs[1].data, 'consecutive frames identical');
  assert.notDeepEqual(bufs[1].data, bufs[2].data, 'consecutive frames identical');
});

test('a 720p frame at 13 s stays under 2 s', () => {
  const buf = createBuffer(1280, 720);
  const started = performance.now();
  renderFrame(buf, FRAME);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 2000, `a complete frame took ${elapsed.toFixed(1)} ms`);
});