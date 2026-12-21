// Layered falling snow: deterministic hash-jittered world particles that fall
// and drift, projected through the very same camera as everything else. The
// flakes are world-locked, so the drone's motion gives them parallax and the
// depth reads without any crawling; nothing is stored that changes between
// frames, so there are no resets and no grid. No Node imports; browser-safe.
// No Math.random: every "random" value is a hash of the flake index.

import { project } from './camera.js';
import { hash2 } from './color.js';
import { clamp, smoothstep } from './mathutil.js';
import { coachX } from './timeline.js';

// The coach's near wall is the z = -1.6 plane (the half-width in train.js).
// A flake at or behind that plane is culled where the coach is, so none can
// drift across the nearer coach from behind it; flake x within GLASS_CULL_X
// of the coach centre counts as "at the coach". Further out, the same depth
// is open sky or valley and the flake is kept.
export const Z_GLASS = -1.6;
const GLASS_CULL_X = 13;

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

// --- the world box the flakes live in ---
// It must cover everything the drone sees from outside the carriage: the
// bridge runs x 0..408, the camera sweeps x 130..288 and z -180..-1.6, and the
// lens reaches 95 m deep, so the box runs well past the glass plane in +z and
// holds open-sky snow against the valley. y starts high enough that no flake
// falls below the ground (y = 0) inside the 30 s film (1.2 m/s * 30 s = 36 m
// of fall).
const BOX = { x0: -20, x1: 430, y0: 36, y1: 130, z0: -190, z1: 100 };

// The flake count, tuned so ~400-900 are visible at the 720p opening.
const N = 14600;

// Cold white-blue; never pure white, so the flakes stay soft.
const SNOW_COL = [206, 220, 240];

// --- the field, built once ---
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
// reach is a couple of sigmas, where the kernel is already negligible.
function splat(buf, px, py, radius, alpha) {
  const { width, height, data } = buf;
  const sigma = Math.max(radius * 0.75, 0.5);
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

// Test helper: the size, opacity and depth of every flake that drawSnow would
// actually draw for a camera/time, so the tests can check the distance-bound
// size and opacity without reading pixels. Mirrors drawSnow's culls.
export function debugFlakeStats(cam, t) {
  const coachCx = coachX(t);
  let count = 0;
  let minDepth = Infinity;
  let maxDepth = -Infinity;
  let minSize = Infinity;
  let maxSize = -Infinity;
  let maxOpacity = -Infinity;
  for (let i = 0; i < N; i++) {
    const f = FIELD[i];
    if (f.z >= Z_GLASS && Math.abs(f.x - coachCx) < GLASS_CULL_X) continue;
    const p = project(cam, at(f, t));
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

// The world position of flake `f` at time `t` (seconds).
function at(f, t) {
  return [
    f.x + DRIFT_X * t + WOBBLE * Math.sin(WOBBLE_RATE * t + f.phase),
    f.y - FALL * t,
    f.z,
  ];
}

// Draws the snow into buf with camera cam at time t (seconds). The whole pass
// fades out as the lens closes on the coach's glass and does nothing once the
// lens is at or behind that plane.
export function drawSnow(buf, cam, t) {
  const gap = Z_GLASS - cam.pos[2];
  if (gap <= 0) return;
  const taper = smoothstep(0, 3, gap);
  if (taper <= 0) return;

  const streakDt = 1 / 60;
  const coachCx = coachX(t);
  for (let i = 0; i < N; i++) {
    const f = FIELD[i];
    // Cull only flakes that are at or behind the glass plane AND alongside the
    // coach, so none drift across the nearer coach from behind it. The same
    // depth over open sky or valley is kept.
    if (f.z >= Z_GLASS && Math.abs(f.x - coachCx) < GLASS_CULL_X) continue;
    const p = project(cam, at(f, t));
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
    if (depth < 6) {
      // Near: a soft out-of-focus streak. Its direction comes from the
      // neighbouring instant and its reach scales with the focal length
      // through the projection; the length is capped so the nearest flakes do
      // not smear across the frame.
      const q = project(cam, at(f, t + streakDt));
      if (q) {
        let dx = q.x - p.x;
        let dy = q.y - p.y;
        const len = Math.hypot(dx, dy);
        if (len > 10) {
          dx *= 10 / len;
          dy *= 10 / len;
        }
        for (let k = 0; k <= 2; k++) {
          const s = k / 2;
          splat(buf, p.x + dx * s, p.y + dy * s, size / 2, opacity * 0.55);
        }
        continue;
      }
    }
    splat(buf, p.x, p.y, size / 2, opacity);
  }
}
