// Tests for T-013: the cliff outcrops are rooted, varied and portal-clear, the
// terrain never overexposes, and three frames near 5 s change yet stay smooth.
// No Node imports beyond node:test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuffer, clear } from '../src/buffer.js';
import { renderFrame, WIDTH, HEIGHT } from '../src/scene.js';
import { cameraAt } from '../src/timeline.js';
import { drawFaces } from '../src/render3d.js';
import { faceNormal, faceCentre } from '../src/mesh.js';
import {
  valleyFaces,
  valleyShade,
  outcropFaces,
  cliffFaceX,
  talusSkirtFaces,
  footBankFaces,
  LEDGE_SNOW,
} from '../src/valley.js';

// --- the outcrops are rooted, varied and portal-clear ---

test('outcrop snow crusts are rooted in the cliff face', () => {
  const crust = outcropFaces().filter((f) => f.colour === LEDGE_SNOW);
  assert.ok(crust.length > 0, 'no snow crusts were built');
  for (const f of crust) {
    let rooted = 0;
    for (const [x, y, z] of f.pts) {
      if (Math.abs(x - cliffFaceX(z, y)) < 1e-6) rooted++;
    }
    assert.ok(rooted >= 2, `a crust is not rooted in the cliff: ${f.pts}`);
  }
});

test('outcrop elevations vary across 8..76 m, not a few fixed shelves', () => {
  const crust = outcropFaces().filter((f) => f.colour === LEDGE_SNOW);
  const ys = crust.map((f) => f.pts[0][1]);
  const min = Math.min(...ys);
  const max = Math.max(...ys);
  assert.ok(min >= 8 && max <= 76, `elevations out of 8..76: ${min}..${max}`);
  assert.ok(max - min > 40, `elevations span only ${max - min} m`);
  const distinct = new Set(ys.map((v) => Math.round(v))).size;
  assert.ok(distinct > 8, `only ${distinct} distinct elevations`);
});

test('no outcrop shelf sits across the portal zone |z|<9, y=26..45', () => {
  for (const f of outcropFaces()) {
    for (const [x, y, z] of f.pts) {
      assert.ok(
        !(Math.abs(z) < 9 && y >= 26 && y <= 45),
        `shelf vertex in portal zone: [${x}, ${y}, ${z}]`,
      );
    }
  }
});

// --- the talus skirt and the foot-bank shore (send-back 2) ---

test('the talus skirt is one connected surface, not detached slabs', () => {
  const skirt = talusSkirtFaces();
  assert.ok(skirt.length > 0, 'no talus faces were built');
  // Two faces are linked when they share a vertex; the whole skirt must be one
  // connected component (the old fan was 13 independent planks).
  const key = (p) => `${p[0]}|${p[1]}|${p[2]}`;
  const vertSets = skirt.map((f) => new Set(f.pts.map(key)));
  const n = skirt.length;
  const adj = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (const v of vertSets[i]) {
        if (vertSets[j].has(v)) {
          adj[i].push(j);
          adj[j].push(i);
          break;
        }
      }
    }
  }
  const seen = new Set([0]);
  const queue = [0];
  while (queue.length) {
    const f = queue.shift();
    for (const g of adj[f]) {
      if (!seen.has(g)) {
        seen.add(g);
        queue.push(g);
      }
    }
  }
  assert.equal(seen.size, n, `only ${seen.size} of ${n} talus faces are connected`);
});

test('the talus skirt normals point up and outward toward the camera', () => {
  const skirt = talusSkirtFaces();
  const cam = cameraAt(284, WIDTH, HEIGHT);
  for (const f of skirt) {
    const nrm = faceNormal(f);
    // Up: the normal has a positive Y component.
    assert.ok(nrm[1] > 0, `a talus normal points down: ${nrm}`);
    // Outward: the normal points towards the camera (the visible side), so the
    // skirt faces +X or -Z rather than into the walls.
    const c = faceCentre(f);
    const dot =
      nrm[0] * (cam.pos[0] - c[0]) +
      nrm[1] * (cam.pos[1] - c[1]) +
      nrm[2] * (cam.pos[2] - c[2]);
    assert.ok(dot > 0, `a talus normal faces away from the camera: ${nrm}`);
  }
});

test('the talus skirt stays within its shared profile bounds', () => {
  const skirt = talusSkirtFaces();
  let xmin = Infinity;
  let xmax = -Infinity;
  let ymin = Infinity;
  let ymax = -Infinity;
  let zmin = Infinity;
  let zmax = -Infinity;
  for (const f of skirt) {
    for (const [x, y, z] of f.pts) {
      xmin = Math.min(xmin, x);
      xmax = Math.max(xmax, x);
      ymin = Math.min(ymin, y);
      ymax = Math.max(ymax, y);
      zmin = Math.min(zmin, z);
      zmax = Math.max(zmax, z);
    }
  }
  // The shared profile sequence spans x=-55..+14, z=-73..-14, heights 5..35 m.
  assert.ok(xmin >= -55 && xmax <= 14, `talus x out of -55..+14: ${xmin}..${xmax}`);
  assert.ok(ymin >= 0 && ymax <= 35, `talus y out of 0..35: ${ymin}..${ymax}`);
  assert.ok(zmin >= -73 && zmax <= -14, `talus z out of -73..-14: ${zmin}..${zmax}`);
});

test('no talus or shore vertex sits in the portal zone', () => {
  for (const f of talusSkirtFaces().concat(footBankFaces())) {
    for (const [x, y, z] of f.pts) {
      assert.ok(
        !(Math.abs(z) < 9 && y >= 26 && y <= 45),
        `vertex in portal zone: [${x}, ${y}, ${z}]`,
      );
    }
  }
});

test('the foot bank ends in a sloping shore, not a straight dark lip', () => {
  const bank = footBankFaces();
  for (const f of bank) {
    const [r, g, b] = f.colour;
    assert.ok(!(r === 30 && g === 44 && b === 70), 'the ruler-straight dark lip is still there');
  }
  // The shore: faces running from the bank top down to y=0, waterline wandering.
  let shore = 0;
  const zs = [];
  for (const f of bank) {
    const ys = f.pts.map(([, y]) => y);
    if (Math.min(...ys) === 0 && Math.max(...ys) > 0) {
      shore++;
      for (const [, y, z] of f.pts) if (y === 0) zs.push(z);
    }
  }
  assert.ok(shore >= 8, `only ${shore} shore faces`);
  const zmin = Math.min(...zs);
  const zmax = Math.max(...zs);
  assert.ok(zmax - zmin > 4, `the waterline barely wanders: ${zmin}..${zmax}`);
});

// --- the terrain never overexposes ---

test('terrain alone has no clipped white or cyan mountain/shelf pixels', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  clear(buf, 4, 6, 12);
  const cam = cameraAt(284, WIDTH, HEIGHT);
  drawFaces(buf, cam, valleyFaces(), valleyShade());
  let maxCh = 0;
  let white = 0;
  let cyan = 0;
  const d = buf.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    maxCh = Math.max(maxCh, r, g, b);
    if (r > 240 && g > 240 && b > 240) white++;
    if (r < 70 && g > 200 && b > 200) cyan++;
  }
  assert.ok(maxCh < 240, `a terrain channel reached ${maxCh} (clipped)`);
  assert.equal(white, 0, `${white} clipped-white terrain pixels`);
  assert.equal(cyan, 0, `${cyan} cyan terrain pixels`);
});

// --- smoothness near 5 s and the render budget ---

test('three consecutive frames near 5 s change slowly but are not identical', () => {
  const frames = [299, 300, 301].map((f) => {
    const buf = createBuffer(WIDTH, HEIGHT);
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
  assert.ok(meanChange(frames[0], frames[1]) < 6, 'frames 299 and 300 change too fast');
  assert.ok(meanChange(frames[1], frames[2]) < 6, 'frames 300 and 301 change too fast');
  let differs = false;
  for (let i = 0; i < frames[0].length; i++) {
    if (frames[0][i] !== frames[1][i]) {
      differs = true;
      break;
    }
  }
  assert.ok(differs, 'frames 299 and 300 are byte-identical');
});

test('a measured 1280x720 frame still renders in under one second', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  const started = performance.now();
  renderFrame(buf, 284);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 1000, `a frame took ${elapsed.toFixed(1)} ms`);
});