// Layered falling snow: deterministic hash-jittered world particles that fall
// and drift, projected through the very same camera as everything else. The
// flakes are world-locked, so the drone's motion gives them parallax and the
// depth reads without any crawling; nothing is stored that changes between
// frames, so there are no resets and no grid. No Node imports; browser-safe.
// No Math.random: every "random" value is a hash of the flake index.
//
// Two fields share one camera and one set of physics. The far field is a wide
// static box of 14,600 flakes carrying the snow against the valley. The near
// field is a much denser field harvested each frame from hashed 3 m cells laid
// around the lens, so the first metres of air always hold snow. Its harvest
// centre is shifted by the fall and drift of the current time, so the cells
// (and the flakes in them) land around the camera at any moment; the distance
// fades end strictly inside the harvest radius, so a cell drops out only once
// its flake is already fully faded — no pop, no grid, no resets.

import { project } from './camera.js';
import { hash2 } from './color.js';
import { clamp, smoothstep } from './mathutil.js';
import { cameraAt, noseX } from './timeline.js';
import { FPS } from './film.js';

// The coach's near wall is the z = -1.6 plane (the half-width in train.js). A
// flake at or behind that plane is hidden by the train wherever the line of
// sight from the lens meets that plane inside the train's own footprint, so
// none can drift across the nearer train from behind it. The footprint is the
// whole train: from 106 m behind the nose to the nose, rail (y = 32) to cab
// roof (y = 36.4) — the ray's crossing, not the flake's own x, decides.
export const Z_GLASS = -1.6;
const TRAIN_TAIL = 106; // metres of train behind the nose
const TRAIN_Y0 = 32; // the rail
const TRAIN_Y1 = 36.4; // the cab roof

// --- the fall and the drift ---
const FALL = 1.2; // m/s downward
const DRIFT_X = 0.35; // m/s steady lateral drift (the wind)
const WOBBLE = 0.5; // m lateral wobble amplitude
const WOBBLE_RATE = 0.5; // rad/s wobble rate

// --- the depth limits, in camera-space metres ---
const DEPTH_NEAR = 0.6;
const DEPTH_FAR = 95;
const NEAR_BAND = 1.5; // metres over which the near limit fades in
const FAR_BAND = 16; // metres over which the far limit fades out

// --- the far field's world box ---
// It must cover everything the drone sees from outside the carriage: the
// bridge runs x 0..408, the camera sweeps x 130..288 and z -180..-1.6, and the
// lens reaches 95 m deep, so the box runs well past the glass plane in +z and
// holds open-sky snow against the valley. y starts high enough that no flake
// falls below the ground (y = 0) inside the 30 s film (1.2 m/s * 30 s = 36 m
// of fall).
const BOX = { x0: -20, x1: 430, y0: 36, y1: 130, z0: -190, z1: 100 };

// The far-field flake count, tuned so ~400-900 are visible at the 720p opening.
const N = 14600;

// Cold white-blue; never pure white, so the flakes stay soft.
const SNOW_COL = [206, 220, 240];

// --- the near field ---
// NEAR_ENUM_R is the radius, around the fall/drift-shifted camera, in which
// 3 m cells are harvested; the distance fades end at NEAR_FADE_OUT1 (17 m,
// inside the 18 m the field is meant to reach), strictly inside the radius, so
// a cell leaves the field only once its flake is already fully faded — the
// boundary sits ~19 m out, past the fade's end. The fade runs on camera
// distance (not camera-space depth) for the same reason: the harvest boundary
// is a distance, and an off-axis flake's depth is shorter than its distance,
// so a depth fade would still pop at the boundary.
const NEAR_CELL = 3; // metres per cell
const NEAR_ENUM_R = 22; // metres around the shifted centre
const NEAR_FADE_IN0 = 0.6; // m, the fade-in starts (matches DEPTH_NEAR)
const NEAR_FADE_IN1 = 2.1; // m, the fade-in ends
const NEAR_FADE_OUT0 = 14; // m, the fade-out starts
const NEAR_FADE_OUT1 = 17; // m, the fade-out ends: the field's extent
const NEAR_SIZE_K = 19.6; // splat radius = NEAR_SIZE_K / depth: ~1.4 px at 14 m
const NEAR_SIZE_MAX = 5; // px, the nearest flakes stop growing here
const NEAR_OP0 = 0.25; // soft opacity range
const NEAR_OP1 = 0.48;

// --- the streak ---
// A near flake is smeared along its own motion over one frame of time, which
// is rendered with the camera of that instant, so the streak carries the
// drone's motion as well as the flake's. The reach approaches STREAK_MAX
// smoothly (a tanh, no hard clamp) and enough splats are laid along it —
// spaced inside the kernel's reach — that the smear reads continuous.
const STREAK_MAX = 24; // px, the smooth cap on a streak's reach
const STREAK_DEPTH = 6; // m, flakes nearer than this are streaked

// --- the far field, built once ---
// Each flake's base position is a hash-jittered point in the box; its size and
// opacity carry a per-flake variation so the field never reads as uniform
// confetti. The fall and the drift are pure functions of time.
const FIELD = [];
for (let i = 0; i < N; i++) {
  FIELD.push({
    x: BOX.x0 + (BOX.x1 - BOX.x0) * hash2(i, 11),
    y: BOX.y0 + (BOX.y1 - BOX.y0) * hash2(i, 23),
    z: BOX.z0 + (BOX.z1 - BOX.z0) * hash2(i, 37),
    phase: hash2(i, 51) * Math.PI * 2,
    size: 0.75 + 0.5 * hash2(i, 67),
    opacity: 0.6 + 0.4 * hash2(i, 83),
  });
}

// Source-over a soft round flake of radius `radius` and coverage `alpha`. The
// kernel is a Gaussian, so a subpixel flake still blends smoothly over the
// pixels it straddles instead of snapping to a hard dot or vanishing; the
// reach is a couple of sigmas, where the kernel is already negligible. The
// sigma never falls below ~0.8 px at 720p (scaled with the buffer), so the
// distant specks stay just visible instead of dying as single faint pixels.
function splat(buf, px, py, radius, alpha) {
  const { width, height, data } = buf;
  const sigma = Math.max(radius * 0.75, 0.8 * (height / 720));
  const reach = sigma * 2.4;
  const x0 = Math.max(0, Math.floor(px - reach));
  const x1 = Math.min(width - 1, Math.ceil(px + reach));
  const y0 = Math.max(0, Math.floor(py - reach));
  const y1 = Math.min(height - 1, Math.ceil(py + reach));
  if (x1 < x0 || y1 < y0) return;
  const inv2s2 = 1 / (2 * sigma * sigma);
  const [cr, cg, cb] = SNOW_COL;
  for (let y = y0; y <= y1; y++) {
    const dy = y - py;
    const dy2 = dy * dy;
    const row = y * width * 4;
    for (let x = x0; x <= x1; x++) {
      const dx = x - px;
      const u = (dx * dx + dy2) * inv2s2;
      if (u > 5) continue;
      const a = Math.exp(-u) * alpha;
      const i = row + x * 4;
      data[i] += (cr - data[i]) * a;
      data[i + 1] += (cg - data[i + 1]) * a;
      data[i + 2] += (cb - data[i + 2]) * a;
    }
  }
}

// The world position of a flake whose base is (bx, by, bz) at time t (seconds).
function atBase(bx, by, bz, phase, t) {
  return [
    bx + DRIFT_X * t + WOBBLE * Math.sin(WOBBLE_RATE * t + phase),
    by - FALL * t,
    bz,
  ];
}

// The world position of far-field flake f at time t.
function at(f, t) {
  return atBase(f.x, f.y, f.z, f.phase, t);
}

// True when the train hides the world point P: P is at or behind the glass
// plane and the ray from the lens to P meets that plane inside the train's
// footprint, so the train stands between the lens and the flake.
function trainHides(cam, P, t) {
  if (P[2] < Z_GLASS) return false;
  const c = cam.pos;
  const dz = P[2] - c[2];
  if (dz < 1e-6) return false;
  const s = (Z_GLASS - c[2]) / dz;
  if (s <= 0) return false;
  const x = c[0] + s * (P[0] - c[0]);
  const y = c[1] + s * (P[1] - c[1]);
  const nx = noseX(t);
  return x >= nx - TRAIN_TAIL && x <= nx && y >= TRAIN_Y0 && y <= TRAIN_Y1;
}

// A soft out-of-focus streak for one near flake: from its projection p at time
// t to its projection at t + 1/FPS taken with the camera of that instant
// (camNext), so the streak is driven by the drone's own motion. The reach is
// capped smoothly at STREAK_MAX. Returns false when the flake is behind the
// next camera, so the caller can fall back to a point splat.
function drawStreak(buf, camNext, p, P1, radius, opacity) {
  const q = project(camNext, P1);
  if (!q) return false;
  let dx = q.x - p.x;
  let dy = q.y - p.y;
  const len = Math.hypot(dx, dy);
  const reach = STREAK_MAX * Math.tanh(len / STREAK_MAX);
  if (len > 1e-6) {
    dx *= reach / len;
    dy *= reach / len;
  }
  const n = clamp(Math.ceil(reach / 2) + 1, 3, 12);
  const a = opacity * 0.55 * (3 / n);
  for (let k = 0; k < n; k++) {
    const s = k / (n - 1);
    splat(buf, p.x + dx * s, p.y + dy * s, radius, a);
  }
  return true;
}

// Harvest the near field: every 3 m cell whose centre lies within NEAR_ENUM_R
// of the fall/drift-shifted camera holds one hash-jittered flake. visit is
// called for each flake that survives the culls, with its projected pixel,
// depth, splat radius, opacity and its world positions at t and t + 1/FPS.
// drawSnow and the debug stats read this one enumeration, so the tests see
// exactly what is drawn.
function eachNearFlake(cam, t, taper, visit) {
  const dt = 1 / FPS;
  const ex = cam.pos[0] - DRIFT_X * t;
  const ey = cam.pos[1] + FALL * t;
  const ez = cam.pos[2];
  const r2 = NEAR_ENUM_R * NEAR_ENUM_R;
  const gx0 = Math.floor((ex - NEAR_ENUM_R) / NEAR_CELL) - 1;
  const gx1 = Math.floor((ex + NEAR_ENUM_R) / NEAR_CELL) + 1;
  const gy0 = Math.floor((ey - NEAR_ENUM_R) / NEAR_CELL) - 1;
  const gy1 = Math.floor((ey + NEAR_ENUM_R) / NEAR_CELL) + 1;
  const gz0 = Math.floor((ez - NEAR_ENUM_R) / NEAR_CELL) - 1;
  const gz1 = Math.floor((ez + NEAR_ENUM_R) / NEAR_CELL) + 1;
  for (let gz = gz0; gz <= gz1; gz++) {
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const mx = gx * NEAR_CELL + NEAR_CELL / 2;
        const my = gy * NEAR_CELL + NEAR_CELL / 2;
        const mz = gz * NEAR_CELL + NEAR_CELL / 2;
        const ax = mx - ex;
        const ay = my - ey;
        const az = mz - ez;
        if (ax * ax + ay * ay + az * az > r2) continue;
        const bx = mx + NEAR_CELL * (hash2(gx, gy * 1000 + gz) - 0.5);
        const by = my + NEAR_CELL * (hash2(gy, gz * 1000 + gx) - 0.5);
        const bz = mz + NEAR_CELL * (hash2(gz, gx * 1000 + gy) - 0.5);
        const phase = hash2(gx + gy, gz + gx) * Math.PI * 2;
        const P = atBase(bx, by, bz, phase, t);
        if (trainHides(cam, P, t)) continue;
        const p = project(cam, P);
        if (!p) continue;
        const depth = p.depth;
        if (depth <= DEPTH_NEAR || depth >= DEPTH_FAR) continue;
        const dist = Math.hypot(
          P[0] - cam.pos[0],
          P[1] - cam.pos[1],
          P[2] - cam.pos[2],
        );
        const fade =
          smoothstep(NEAR_FADE_IN0, NEAR_FADE_IN1, dist) *
          (1 - smoothstep(NEAR_FADE_OUT0, NEAR_FADE_OUT1, dist)) *
          taper;
        if (fade <= 0.004) continue;
        const radius = clamp(NEAR_SIZE_K / depth, 1.0, NEAR_SIZE_MAX);
        const opacity =
          (NEAR_OP0 +
            (NEAR_OP1 - NEAR_OP0) * hash2(gx * 5 + gy, gz * 3 + gx)) *
          fade;
        if (opacity <= 0.01) continue;
        visit(p, depth, radius, opacity, P, atBase(bx, by, bz, phase, t + dt));
      }
    }
  }
}

// Test helper: the size, opacity and depth of every far-field flake that
// drawSnow would actually draw for a camera/time, so the tests can check the
// distance-bound size and opacity without reading pixels. Mirrors drawSnow's
// culls.
export function debugFlakeStats(cam, t) {
  let count = 0;
  let minDepth = Infinity;
  let maxDepth = -Infinity;
  let minSize = Infinity;
  let maxSize = -Infinity;
  let maxOpacity = -Infinity;
  for (let i = 0; i < N; i++) {
    const f = FIELD[i];
    const P = at(f, t);
    if (trainHides(cam, P, t)) continue;
    const p = project(cam, P);
    if (!p) continue;
    const depth = p.depth;
    if (depth <= DEPTH_NEAR || depth >= DEPTH_FAR) continue;
    const near = smoothstep(DEPTH_NEAR, DEPTH_NEAR + NEAR_BAND, depth);
    const far = 1 - smoothstep(DEPTH_FAR - FAR_BAND, DEPTH_FAR, depth);
    const fade = near * far;
    if (fade <= 0.004) continue;
    const size = clamp((30 / depth) * f.size, 0.6, 10);
    const opacity = (0.5 - 0.34 * smoothstep(12, 88, depth)) * f.opacity * fade;
    if (opacity <= 0.01) continue;
    count++;
    if (depth < minDepth) minDepth = depth;
    if (depth > maxDepth) maxDepth = depth;
    if (size < minSize) minSize = size;
    if (size > maxSize) maxSize = size;
    if (opacity > maxOpacity) maxOpacity = opacity;
  }
  return { count, minDepth, maxDepth, minSize, maxSize, maxOpacity };
}

// Test helper: how many near-field flakes are actually visible on screen at a
// camera/time — the 2..16 m band the director reviews and the within-6 m
// subset of it. Reads the same enumeration drawSnow uses (so the culls match);
// the on-screen test is the difference, because "visible" means on screen —
// drawSnow splats the same flakes and lets the buffer clip the rest. Taper is
// 1: the lens is well outside the glass at every reviewed time.
export function debugNearStats(cam, t) {
  let band = 0;
  let within6 = 0;
  eachNearFlake(cam, t, 1, (p, depth) => {
    if (p.x < 0 || p.x >= cam.width || p.y < 0 || p.y >= cam.height) return;
    if (depth >= 2 && depth <= 16) band++;
    if (depth >= 2 && depth < 6) within6++;
  });
  return { band, within6 };
}

// Test helper: the mean screen-space streak vector of the near flakes that are
// streaked at a camera/time, so the tests can check the streaks are driven by
// the camera's own motion. Mirrors drawStreak's direction, before the cap.
export function debugNearStreak(cam, t) {
  const camNext = cameraAt((t + 1 / FPS) * FPS, cam.width, cam.height);
  let dx = 0;
  let dy = 0;
  let n = 0;
  eachNearFlake(cam, t, 1, (p, depth, radius, opacity, P, P1) => {
    if (depth >= STREAK_DEPTH) return;
    const q = project(camNext, P1);
    if (!q) return;
    dx += q.x - p.x;
    dy += q.y - p.y;
    n++;
  });
  return n > 0 ? { dx: dx / n, dy: dy / n, n } : { dx: 0, dy: 0, n: 0 };
}

// Draws the snow into buf with camera cam at time t (seconds). The whole pass
// fades out as the lens closes on the coach's glass and does nothing once the
// lens is at or behind that plane.
export function drawSnow(buf, cam, t) {
  const gap = Z_GLASS - cam.pos[2];
  if (gap <= 0) return;
  const taper = smoothstep(0, 3, gap);
  if (taper <= 0) return;

  // The camera one frame of time ahead, for the streaks' second sample.
  const camNext = cameraAt((t + 1 / FPS) * FPS, buf.width, buf.height);

  // The far field: the wide static box against the valley.
  for (let i = 0; i < N; i++) {
    const f = FIELD[i];
    const P = at(f, t);
    if (trainHides(cam, P, t)) continue;
    const p = project(cam, P);
    if (!p) continue;
    const depth = p.depth;
    if (depth <= DEPTH_NEAR || depth >= DEPTH_FAR) continue;
    const near = smoothstep(DEPTH_NEAR, DEPTH_NEAR + NEAR_BAND, depth);
    const far = 1 - smoothstep(DEPTH_FAR - FAR_BAND, DEPTH_FAR, depth);
    const fade = near * far * taper;
    if (fade <= 0.004) continue;
    const size = clamp((30 / depth) * f.size, 0.6, 10);
    const opacity =
      (0.5 - 0.34 * smoothstep(12, 88, depth)) * f.opacity * fade;
    if (opacity <= 0.01) continue;
    if (depth < STREAK_DEPTH) {
      if (drawStreak(buf, camNext, p, at(f, t + 1 / FPS), size / 2, opacity)) {
        continue;
      }
    }
    splat(buf, p.x, p.y, size / 2, opacity);
  }

  // The near field: the dense field around the lens.
  eachNearFlake(cam, t, taper, (p, depth, radius, opacity, P, P1) => {
    if (depth < STREAK_DEPTH) {
      if (drawStreak(buf, camNext, p, P1, radius, opacity)) return;
    }
    splat(buf, p.x, p.y, radius, opacity);
  });
}