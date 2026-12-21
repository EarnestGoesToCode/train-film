// Tests for T-006: the tunnel portal, the approach glow and the headlamp beam.
// Geometry extents, the rising luminance at the approach, the beam's axis and
// falloff, fractional motion, and the smoothness of the frames around 6 s.
// Times come from FPS and the timeline, never from hardcoded frame numbers
// where it matters. No Node imports beyond node:test.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TUNNEL,
  tunnelFaces,
  tunnelShade,
  portalGlow,
  beamAt,
  beamIntensity,
} from '../src/tunnel.js';
import { renderFrame, renderLayers, WIDTH, HEIGHT } from '../src/scene.js';
import { createBuffer } from '../src/buffer.js';
import { cameraAt, noseX } from '../src/timeline.js';
import { project, createCamera } from '../src/camera.js';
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

// --- the portal geometry ---

test('the opening is sooty black, 7 m wide, from y=31.5 to 39.5 at the portal plane', () => {
  const faces = tunnelFaces();
  const open = faces.find((f) => f.night);
  assert.ok(open, 'no night (opening) face');
  let y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of open.pts) {
    y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
    z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]);
    assert.ok(Math.abs(p[0] - TUNNEL.faceX) < 0.01, `opening x=${p[0]}`);
  }
  assert.ok(Math.abs(y0 - 31.5) < 0.01, `sill y=${y0}`);
  assert.ok(Math.abs(y1 - 39.5) < 0.01, `apex y=${y1}`);
  assert.ok(Math.abs(z0 + 3.5) < 0.01 && Math.abs(z1 - 3.5) < 0.01, `opening z=${z0}..${z1}`);
});

test('the surround is about 14 m across and the portal faces +X', () => {
  const faces = tunnelFaces();
  let z0 = Infinity, z1 = -Infinity, x1 = -Infinity;
  for (const f of faces) {
    for (const p of f.pts) {
      z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]);
      x1 = Math.max(x1, p[0]);
    }
  }
  const across = z1 - z0;
  assert.ok(across > 13 && across < 15.5, `surround across=${across.toFixed(2)} m`);
  // The portal stands proud of the cliff towards the approaching camera.
  assert.ok(x1 > TUNNEL.faceX, 'the portal does not project towards +X');
});

test('the arch carries at least 16 radial voussoirs with subtle variation', () => {
  const faces = tunnelFaces();
  const vx = TUNNEL.faceX + 0.1;
  const vous = faces.filter((f) => f.pts.every((p) => Math.abs(p[0] - vx) < 0.01));
  assert.ok(vous.length >= 16, `only ${vous.length} voussoirs`);
  // Subtle variation: the stones are not all one colour.
  const shades = new Set(vous.map((f) => f.colour.map((v) => Math.round(v)).join(',')));
  assert.ok(shades.size >= 4, `the voussoirs are not varied (${shades.size} shades)`);
});

test('the portal mesh and shade are built once and cached', () => {
  const faces = tunnelFaces();
  const shade = tunnelShade();
  assert.equal(tunnelFaces(), faces, 'the portal mesh is rebuilt');
  assert.equal(tunnelShade(), shade, 'the shade is rebuilt');
  assert.ok(faces.length > 40, 'the portal looks empty');
});

// --- the approach glow ---

test('the approach glow rises from zero to luminous over the first six seconds', () => {
  assert.ok(portalGlow(0) < 0.01, `glow at 0s is ${portalGlow(0)}`);
  assert.ok(portalGlow(6) > 0.99, `glow at 6s is ${portalGlow(6)}`);
  let prev = -1;
  for (let t = 0; t <= 6.001; t += 0.25) {
    const g = portalGlow(t);
    assert.ok(g >= prev - 1e-9, `the glow dipped at t=${t}`);
    prev = g;
  }
  // It fades away after the engine has departed, so the portal is not lit forever.
  assert.ok(portalGlow(9) < 0.05, `the spill has not faded at 9s (${portalGlow(9)})`);
});

test('the rendered portal brightens as the engine approaches', () => {
  const centreLum = (frame) => {
    const cam = cameraAt(frame, WIDTH, HEIGHT);
    const q = project(cam, [TUNNEL.faceX, 35.5, 0]);
    const buf = createBuffer(WIDTH, HEIGHT);
    renderFrame(buf, frame);
    if (!q) return -1;
    const x = Math.round(q.x), y = Math.round(q.y);
    if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return -1;
    const i = (y * WIDTH + x) * 4;
    return buf.data[i] + buf.data[i + 1] + buf.data[i + 2];
  };
  const l0 = centreLum(0);
  const l3 = centreLum(Math.round(3 * FPS));
  const l5 = centreLum(Math.round(5 * FPS));
  assert.ok(l0 > 0 && l3 > 0 && l5 > 0, 'the portal did not project on screen');
  assert.ok(l3 > l0, `the portal did not brighten by 3s (${l0} -> ${l3})`);
  assert.ok(l5 > l3, `the portal did not brighten by 5s (${l3} -> ${l5})`);
});

// --- the headlamp beam ---

test('the beam runs along +X tilted slightly down, 34 m long, once the nose is out', () => {
  assert.equal(beamAt(5), null, 'the beam is lit before the nose reaches the portal');
  const beam = beamAt(Math.round(7 * FPS) / FPS);
  assert.ok(beam, 'no beam at 7s');
  assert.ok(beam.dir[0] > 0.99, `beam x=${beam.dir[0]}`);
  assert.ok(beam.dir[1] < 0 && beam.dir[1] > -0.2, `beam does not tilt down (${beam.dir[1]})`);
  assert.ok(Math.abs(beam.dir[2]) < 0.01, `beam z=${beam.dir[2]}`);
  assert.ok(beam.len === TUNNEL.beamLen && beam.len === 34, `beam len=${beam.len}`);
  // The lamp sits just proud of the nose.
  assert.ok(Math.abs(beam.lamp[0] - (noseX(7) + 0.02)) < 1e-6, 'the lamp is not at the nose');
  assert.ok(Math.abs(beam.lamp[1] - TUNNEL.lampY) < 1e-6, 'the lamp is not at lampY');
});

test('the beam fades along its axis and across it, densest at the core', () => {
  const t = 7;
  const cam = cameraAt(Math.round(t * FPS), WIDTH, HEIGHT);
  const beam = beamAt(t);
  const [lx, ly, lz] = beam.lamp;
  const [dx, dy] = beam.dir;
  const at = (s, d) => beamIntensity(cam, t, [lx + dx * s, ly + dy * s, lz + d]);
  // Along the axis: brightest at the lamp, fading out, gone past the end.
  assert.ok(at(0, 0) > at(10, 0), 'the beam does not fade along its axis');
  assert.ok(at(10, 0) > at(25, 0), 'the beam does not fade along its axis');
  assert.ok(at(34, 0) < 0.01, `the beam is still bright past its length (${at(34, 0)})`);
  // Across it: dense at the core, softening outwards.
  assert.ok(at(10, 0) > at(10, 1), 'the beam is not densest at its core');
  assert.ok(at(10, 1) > at(10, 4), 'the beam does not soften outwards');
});

test('the beam is brighter and wider when the camera faces the lamp', () => {
  const t = 7;
  const beam = beamAt(t);
  const [lx, ly, lz] = beam.lamp;
  const mid = [lx + beam.dir[0] * 10, ly + beam.dir[1] * 10, lz];
  const lookAt = { pos: [lx - 40, 36, -20] };
  // Two cameras from the same spot: one aimed at the lamp, one away from it.
  const camAt = cameraFacing(lookAt.pos, [lx, ly, lz]);
  const camAway = cameraFacing(lookAt.pos, [lx - 40, 36, -60]);
  const facing = beamIntensity(camAt, t, mid);
  const away = beamIntensity(camAway, t, mid);
  assert.ok(facing > away, `the beam is not brighter when faced (${facing} vs ${away})`);
  const extent = (cam) => {
    let last = 0;
    for (let d = 0; d < 8; d += 0.25) {
      if (beamIntensity(cam, t, [mid[0], mid[1], mid[2] + d]) > 0.05) last = d;
    }
    return last;
  };
  assert.ok(extent(camAt) > extent(camAway), 'the beam is not wider when faced');
});

// A camera at `pos` looking at `target`, built the same way the timeline does.
function cameraFacing(pos, target) {
  return createCamera({ pos, target, fov: 55, width: WIDTH, height: HEIGHT });
}

// --- motion and smoothness ---

test('the beam and glow move smoothly across fractional frames near 6 s', () => {
  const frames = [359.5, 360.0, 360.5].map((f) => {
    const buf = createBuffer(WIDTH, HEIGHT);
    renderFrame(buf, f);
    return buf;
  });
  assert.ok(meanDelta(frames[0], frames[1]) < 10, `359.5->360 too large`);
  assert.ok(meanDelta(frames[1], frames[2]) < 10, `360->360.5 too large`);
  assert.notDeepEqual(frames[0].data, frames[1].data, '359.5 and 360 identical');
  assert.notDeepEqual(frames[1].data, frames[2].data, '360 and 360.5 identical');
});

test('frames at 6 s +/- 1 are not identical and change by less than 10', () => {
  const f0 = Math.round(6 * FPS);
  const bufs = [f0 - 1, f0, f0 + 1].map((f) => {
    const buf = createBuffer(WIDTH, HEIGHT);
    renderFrame(buf, f);
    return buf;
  });
  assert.ok(meanDelta(bufs[0], bufs[1]) < 10, `delta ${f0 - 1}->${f0} too large`);
  assert.ok(meanDelta(bufs[1], bufs[2]) < 10, `delta ${f0}->${f0 + 1} too large`);
  assert.notDeepEqual(bufs[0].data, bufs[1].data, `${f0 - 1} and ${f0} identical`);
  assert.notDeepEqual(bufs[1].data, bufs[2].data, `${f0} and ${f0 + 1} identical`);
});

// --- integration ---

test('models:false still omits the tunnel', () => {
  const frame = Math.round(3 * FPS);
  const on = createBuffer(WIDTH, HEIGHT);
  const off = createBuffer(WIDTH, HEIGHT);
  renderFrame(on, frame);
  renderLayers(off, frame, { models: false });
  let differs = false;
  for (let i = 0; i < on.data.length; i++) {
    if (on.data[i] !== off.data[i]) {
      differs = true;
      break;
    }
  }
  assert.ok(differs, 'models:false made no difference to the frame');
});

test('a full 720p frame with the tunnel and beam renders in under 1 s', () => {
  const buf = createBuffer(WIDTH, HEIGHT);
  const started = performance.now();
  renderFrame(buf, Math.round(6.5 * FPS));
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 1000, `a frame took ${elapsed.toFixed(1)} ms`);
});