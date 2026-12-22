// Tests for T-023: perspective-correct smooth shading, the reusable z-buffer,
// and the smooth mountain ridges of the opening frame. No Node imports beyond
// node:test.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createBuffer, clear } from '../src/buffer.js';
import { createCamera } from '../src/camera.js';
import { drawFaces } from '../src/render3d.js';
import { valleyFaces, valleyShade } from '../src/valley.js';
import { renderFrame, WIDTH, HEIGHT } from '../src/scene.js';
import { cameraAt } from '../src/timeline.js';

// A 64x64 camera at the origin looking down +z with fov 90: focal = 32.
function makeCam() {
  return createCamera({
    pos: [0, 0, 0],
    target: [0, 0, 1],
    width: 64,
    height: 64,
    fov: 90,
  });
}

function unit(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}

function dist3(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

// The independent reference used to check the renderer's interpolation: the
// camera basis straight from the camera, screen-space barycentrics, and the
// perspective weights l/z. Deliberately written out longhand.
function referenceAt(cam, pts, normals, px, py) {
  const toCam = (p) => {
    const d = [p[0] - cam.pos[0], p[1] - cam.pos[1], p[2] - cam.pos[2]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return [dot(d, cam.right), dot(d, cam.up), dot(d, cam.forward)];
  };
  const v = pts.map((p) => toCam(p));
  const sx = v.map((c) => cam.width / 2 + (cam.focal * c[0]) / c[2]);
  const sy = v.map((c) => cam.height / 2 - (cam.focal * c[1]) / c[2]);
  const xc = px + 0.5;
  const yc = py + 0.5;
  const e = (i, j) =>
    (sx[j] - sx[i]) * (yc - sy[i]) - (sy[j] - sy[i]) * (xc - sx[i]);
  const w0 = e(1, 2);
  const w1 = e(2, 0);
  const w2 = e(0, 1);
  const area = w0 + w1 + w2; // the identity: l0+l1+l2 == 1
  const l = [w0 / area, w1 / area, w2 / area];
  const q = l.map((li, i) => li / v[i][2]);
  const D = q[0] + q[1] + q[2];
  const pos = [0, 1, 2].map((k) => (q[0] * pts[0][k] + q[1] * pts[1][k] + q[2] * pts[2][k]) / D);
  const nrm = unit(
    [0, 1, 2].map(
      (k) => (q[0] * normals[0][k] + q[1] * normals[1][k] + q[2] * normals[2][k]) / D,
    ),
  );
  // The screen-linear (wrong) interpolation, to prove perspective matters.
  const lin = unit([0, 1, 2].map((k) => l[0] * normals[0][k] + l[1] * normals[1][k] + l[2] * normals[2][k]));
  return { pos, nrm, depth: 1 / D, lin };
}

test('attributes interpolate perspective-correctly at pixel centres', () => {
  const cam = makeCam();
  // One triangle, strongly slanted: the left edge at z=8, the apex at z=32,
  // so 1/z changes fast across the face and screen-linear weights would be
  // visibly wrong.
  const pts = [
    [-6, -6, 8],
    [-6, 6, 8],
    [6, 0, 32],
  ];
  const normals = [
    unit([0, 0, -1]),
    unit([0.5, 0.3, -1]),
    unit([0.9, -0.2, -1]),
  ];
  const face = { pts, normals, colour: [128, 128, 128] };
  const seen = [];
  const shade = (f, normal, position, depth) => {
    seen.push({ normal: [...normal], position: [...position], depth });
    return [(normal[0] + 1) * 120, (normal[1] + 1) * 120, 40];
  };
  const buf = createBuffer(64, 64);
  clear(buf, 0, 0, 0);
  const drawn = drawFaces(buf, cam, [face], shade);
  assert.equal(drawn, 1);
  assert.ok(seen.length > 300, `only ${seen.length} shaded pixels`);

  const ref = referenceAt(cam, pts, normals, 20, 32);
  const hit = seen.find((s) => dist3(s.position, ref.pos) < 1e-9);
  assert.ok(hit, 'no shaded pixel at the reference position');
  assert.ok(dist3(hit.normal, ref.nrm) < 1e-9, 'normal is not the perspective-correct one');
  assert.ok(Math.abs(hit.depth - ref.depth) < 1e-9, 'depth is not perspective-correct');
  assert.ok(
    dist3(hit.normal, ref.lin) > 1e-3,
    'the interpolation matches the screen-linear one: not perspective-correct',
  );
});

test('a smooth face shades a continuous gradient, not flat bands', () => {
  const cam = makeCam();
  const pts = [
    [-6, -6, 8],
    [-6, 6, 8],
    [6, 0, 32],
  ];
  const normals = [
    unit([0, 0, -1]),
    unit([0.5, 0.3, -1]),
    unit([0.9, -0.2, -1]),
  ];
  const face = { pts, normals, colour: [128, 128, 128] };
  const shade = (f, normal) => [128 + normal[0] * 120, 128 + normal[1] * 120, 128];
  const buf = createBuffer(64, 64);
  clear(buf, 0, 0, 0);
  drawFaces(buf, cam, [face], shade);
  const distinct = new Set();
  let maxStep = 0;
  for (let x = 10; x < 36; x++) {
    const i = (32 * 64 + x) * 4;
    distinct.add(`${buf.data[i]},${buf.data[i + 1]},${buf.data[i + 2]}`);
    if (x > 10) {
      const j = i - 4;
      const step =
        Math.abs(buf.data[i] - buf.data[j]) +
        Math.abs(buf.data[i + 1] - buf.data[j + 1]) +
        Math.abs(buf.data[i + 2] - buf.data[j + 2]);
      maxStep = Math.max(maxStep, step);
    }
  }
  assert.ok(distinct.size >= 15, `only ${distinct.size} distinct colours on the row`);
  assert.ok(maxStep < 12, `a jump of ${maxStep} between neighbouring pixels`);
});

test('depth-tested triangles resolve overlap independently of input order', () => {
  const cam = makeCam();
  // The big face's centre is NEARER than the small face's, so the painter's
  // algorithm paints the small one first and the big one on top — wrong at
  // the pixels where the small face is actually in front. The z-buffer fixes
  // that, and the picture stops depending on the input order.
  const bigPts = [[-8, -8, 4], [-8, 8, 4], [8, 8, 14]];
  const smallPts = [[-2, -2, 8], [0, 2, 8], [2, -2, 8]];
  const flat = [0, 0, -1];
  const smoothFace = (pts, colour, depthTest) => {
    const f = { pts, colour, normals: pts.map(() => flat) };
    if (depthTest) f.depthTest = true;
    return f;
  };
  const idx = 30 * 64 + 30; // a pixel inside both, small nearer there

  // Without depthTest the painter loses: the big face sorts nearer, is
  // painted last, and covers the small face that is actually in front.
  const plain = createBuffer(64, 64);
  clear(plain, 0, 0, 0);
  drawFaces(
    plain,
    cam,
    [smoothFace(bigPts, [255, 0, 0]), smoothFace(smallPts, [0, 0, 255])],
  );
  assert.deepEqual(
    [...plain.data.subarray(idx * 4, idx * 4 + 3)],
    [255, 0, 0],
    'the painter should lose here',
  );

  // With depthTest the z-buffer resolves it the same way in either order.
  const idsA = new Uint16Array(64 * 64);
  const bufA = createBuffer(64, 64);
  clear(bufA, 0, 0, 0);
  drawFaces(
    bufA,
    cam,
    [smoothFace(bigPts, [255, 0, 0], true), smoothFace(smallPts, [0, 0, 255], true)],
    null,
    idsA,
  );
  const idsB = new Uint16Array(64 * 64);
  const bufB = createBuffer(64, 64);
  clear(bufB, 0, 0, 0);
  drawFaces(
    bufB,
    cam,
    [smoothFace(smallPts, [0, 0, 255], true), smoothFace(bigPts, [255, 0, 0], true)],
    null,
    idsB,
  );
  assert.deepEqual([...bufA.data], [...bufB.data], 'the z-buffer result depends on input order');
  assert.equal(idsA[idx], 2, 'the nearer small face must win the pixel');
  assert.deepEqual([...bufA.data.subarray(idx * 4, idx * 4 + 3)], [0, 0, 255]);
});

test('smooth faces keep ids and clip at the near plane', () => {
  const cam = makeCam();
  const flat = [0, 0, -1];
  const crossing = {
    pts: [[-2, -2, -5], [-2, 2, 10], [2, 2, 10], [2, -2, -5]],
    normals: [flat, flat, flat, flat],
    colour: [200, 100, 50],
    depthTest: true,
  };
  const buf = createBuffer(64, 64);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(64 * 64);
  const drawn = drawFaces(buf, cam, [crossing], null, ids);
  assert.equal(drawn, 1);
  let tagged = 0;
  for (let i = 0; i < ids.length; i++) {
    if (ids[i] === 1) tagged++;
    else if (ids[i] !== 0) assert.fail('unexpected id');
  }
  assert.ok(tagged > 100, `only ${tagged} pixels tagged`);
  // The visible part is the clipped remainder, in the face's own colour.
  let found = false;
  for (let i = 0; i < buf.data.length; i += 4) {
    if (buf.data[i] === 200 && buf.data[i + 1] === 100 && buf.data[i + 2] === 50) found = true;
  }
  assert.ok(found, 'the clipped face was not drawn in its colour');

  const behind = {
    pts: [[-2, -2, -10], [-2, 2, -10], [2, 2, -10], [2, -2, -10]],
    normals: [flat, flat, flat, flat],
    colour: [255, 255, 255],
  };
  const buf2 = createBuffer(64, 64);
  clear(buf2, 9, 9, 9);
  assert.equal(drawFaces(buf2, cam, [behind]), 0);
  for (let i = 0; i < buf2.data.length; i += 4) {
    assert.deepEqual([...buf2.data.subarray(i, i + 4)], [9, 9, 9, 255]);
  }
});

test('face.surface runs after shade and its return is what gets written', () => {
  const cam = makeCam();
  const face = {
    pts: [[-5, -5, 10], [-5, 5, 10], [5, 5, 10], [5, -5, 10]],
    normals: [[0, 0, -1], [0, 0, -1], [0, 0, -1], [0, 0, -1]],
    colour: [10, 20, 30],
  };
  const calls = [];
  const shade = (f, normal, position, depth) => [10, 20, 30];
  face.surface = (rgb, position, normal, depth, camArg) => {
    calls.push({ rgb: [...rgb], position: [...position], normal: [...normal], depth, camArg });
    return [30, 20, 10];
  };
  const buf = createBuffer(64, 64);
  clear(buf, 0, 0, 0);
  drawFaces(buf, cam, [face], shade);
  assert.ok(calls.length > 100, `only ${calls.length} surface calls`);
  const c = calls[0];
  assert.deepEqual(c.rgb, [10, 20, 30], 'surface did not get the shaded rgb');
  assert.ok(Math.abs(c.normal[2] + 1) < 1e-9, 'surface did not get the normal');
  assert.ok(Math.abs(c.depth - 10) < 1e-9, 'surface did not get the depth');
  assert.equal(c.camArg, cam, 'surface did not get the camera');
  assert.ok(Math.abs(c.position[2] - 10) < 1e-9, 'surface did not get the world position');
  const centre = (32 * 64 + 32) * 4;
  assert.deepEqual([...buf.data.subarray(centre, centre + 4)], [30, 20, 10, 255]);
});

test('the valley ridges are smooth depth-tested faces with unit normals', () => {
  const faces = valleyFaces();
  const ridges = faces.filter((f) => f.depthTest);
  assert.ok(ridges.length > 3000, `only ${ridges.length} ridge faces`);
  const tints = new Set();
  for (const f of ridges) {
    assert.equal(f.normals.length, f.pts.length, 'one normal per point');
    for (const n of f.normals) {
      const l = Math.hypot(n[0], n[1], n[2]);
      assert.ok(Math.abs(l - 1) < 1e-9, 'ridge normals must be unit');
    }
    assert.equal(typeof f.surface, 'function', 'ridges carry a snow surface');
    tints.add(f.colour.join(','));
  }
  // One tint per layer and band, not per triangle: no random per-triangle
  // tints left.
  assert.ok(tints.size <= 8, `${tints.size} distinct ridge tints`);
});

test('frame 0 mountains shade smoothly, with no vertical stripes', () => {
  const cam = cameraAt(0, WIDTH, HEIGHT);
  const ridges = valleyFaces().filter((f) => f.depthTest);
  const buf = createBuffer(WIDTH, HEIGHT);
  clear(buf, 0, 0, 0);
  const ids = new Uint16Array(WIDTH * HEIGHT);
  const drawn = drawFaces(buf, cam, ridges, valleyShade(), ids);
  assert.ok(drawn > 3000, `only ${drawn} ridge faces drawn`);
  // The three layers are contiguous blocks of equal size in the faces array,
  // so a pixel's layer is derivable from its id. Only same-layer neighbour
  // pairs are measured: a nearer ridge overlapping a farther one is a real
  // silhouette edge, not a shading artefact.
  const perLayer = ridges.length / 3;
  assert.ok(Number.isInteger(perLayer), 'ridge faces are not three equal layers');
  const layerOf = (id) => Math.floor((id - 1) / perLayer);
  let steps = 0;
  let maxStep = 0;
  for (let y = 140; y < 340; y++) {
    for (let x = 640; x < WIDTH - 1; x++) {
      const idA = ids[y * WIDTH + x];
      const idB = ids[y * WIDTH + x + 1];
      if (!idA || !idB || layerOf(idA) !== layerOf(idB)) continue;
      const o = (y * WIDTH + x) * 4;
      const d =
        Math.abs(buf.data[o] - buf.data[o + 4]) +
        Math.abs(buf.data[o + 1] - buf.data[o + 5]) +
        Math.abs(buf.data[o + 2] - buf.data[o + 6]);
      steps++;
      if (d > maxStep) maxStep = d;
    }
    // Vertical neighbours too: the snowline is a gradient, not a step.
    for (let x = 640; x < WIDTH - 1; x++) {
      const idA = ids[y * WIDTH + x];
      const idB = ids[(y + 1) * WIDTH + x];
      if (!idA || !idB || layerOf(idA) !== layerOf(idB)) continue;
      const o = (y * WIDTH + x) * 4;
      const d =
        Math.abs(buf.data[o] - buf.data[o + WIDTH * 4]) +
        Math.abs(buf.data[o + 1] - buf.data[o + WIDTH * 4 + 1]) +
        Math.abs(buf.data[o + 2] - buf.data[o + WIDTH * 4 + 2]);
      steps++;
      if (d > maxStep) maxStep = d;
    }
  }
  assert.ok(steps > 20000, `only ${steps} ridge pixel pairs`);
  assert.ok(maxStep < 45, `a step of ${maxStep} between neighbouring pixels`);
});

test('three adjacent small frames are stable and not identical', () => {
  const frames = [0, 1, 2].map((f) => {
    const buf = createBuffer(320, 180);
    renderFrame(buf, f);
    return buf.data;
  });
  const meanChange = (a, b) => {
    let sum = 0;
    for (let i = 0; i < a.length; i += 4) {
      sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    }
    return sum / (a.length / 4) / 3;
  };
  assert.ok(meanChange(frames[0], frames[1]) < 6, 'frames 0 and 1 change too fast');
  assert.ok(meanChange(frames[1], frames[2]) < 6, 'frames 1 and 2 change too fast');
  let differs = false;
  for (let i = 0; i < frames[0].length; i++) {
    if (frames[0][i] !== frames[1][i]) {
      differs = true;
      break;
    }
  }
  assert.ok(differs, 'frames 0 and 1 are byte-identical');
});

test('a full 1280x720 frame renders in under two seconds', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  const started = performance.now();
  renderFrame(buf, 0);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 2000, `a frame took ${elapsed.toFixed(1)} ms`);
});