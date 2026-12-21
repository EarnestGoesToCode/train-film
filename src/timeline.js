// The film's timeline: for any frame — fractional allowed — this says where
// the camera is and how far through the film we are. Every function works in
// seconds or in normalized progress, never in a hardcoded frame number.
// No Node imports; browser-safe.

import { createCamera } from './camera.js';
import { clamp, smoothstep } from './mathutil.js';
import { FPS, FRAMES } from './film.js';

// Seconds since the start of the film for a given frame.
export function timeAt(frame) {
  return frame / FPS;
}

// The film's one "how far through are we" number: 0 at frame 0, 1 at the
// last frame, rising smoothly and never decreasing. Derived from FRAMES.
export function progressAt(frame) {
  return clamp(frame / (FRAMES - 1), 0, 1);
}

// The train's timing. The nose of the engine leaves the (future) portal at
// x = 0 at t = 6 s, running at a steady 20 m/s along +X. The selected first
// coach is 32 m behind the nose. Both are exported so the train, the cabin
// and the tests all read the same two numbers.
export function noseX(t) {
  return 20 * (t - 6);
}

export function coachX(t) {
  return noseX(t) - 32;
}

// --- the drone move ---
// One continuous C1 path for the whole film. Position and orientation are
// each a cubic Hermite spline through keyframes (Catmull-Rom tangents), so
// nothing stops, snaps or turns abruptly. Keyframes: [seconds, pos, yaw,
// pitch]; yaw 0 looks along +Z and yaw pi/2 along +X, pitch is elevation.
const KEYS = [
  [0.0, [130, 76, -180], -0.4094, -0.1573],
  [6.0, [70, 49, -85], -0.688, -0.1176],
  [10.0, [116, 39, -34], -0.9343, -0.0699],
  [13.0, [143, 35, -16], -0.4636, -0.0559],
  [22.0, [288, 34.4, -5.5], 0, 0],
];

// The crossing, from 22 s on. X matches the train exactly (coachX), Z slides
// from -5.5 through the opening plane at -1.6 (at 25.5 s) to 0 (at 27.6 s),
// and the view rotates from +Z into +X between 25.5 s and 27.6 s. CZ0 is the
// Z speed at the 22 s hand-over; the approach spline is given the same
// tangent, so the join is C1.
const CZ0 = 1.1;
const Z_OPEN = -1.6;
const T_OPEN = 25.5;
const T_INSIDE = 27.6;

// Cubic Hermite of one scalar channel between two keys, tangents per second.
function hermite1(t, t0, t1, v0, v1, m0, m1) {
  const dt = t1 - t0;
  const s = clamp((t - t0) / dt, 0, 1);
  const s2 = s * s;
  const s3 = s2 * s;
  return (
    (2 * s3 - 3 * s2 + 1) * v0 +
    (s3 - 2 * s2 + s) * m0 * dt +
    (-2 * s3 + 3 * s2) * v1 +
    (s3 - s2) * m1 * dt
  );
}

// Z of the crossing: two joined cubics through (22,-5.5), (25.5,-1.6),
// (27.6,0), tangent CZ0 at 22 s and 0 at 27.6 s.
function crossingZ(t) {
  if (t <= 22) return -5.5;
  if (t <= T_OPEN) return hermite1(t, 22, T_OPEN, -5.5, Z_OPEN, CZ0, 0.9);
  if (t <= T_INSIDE) return hermite1(t, T_OPEN, T_INSIDE, Z_OPEN, 0, 0.9, 0);
  return 0;
}

// Yaw of the crossing: 0 until 25.5 s, a smoothstep turn into +X by 27.6 s,
// held after. Smoothstep has zero slope at both ends, so the turn starts and
// ends without a jerk.
function crossingYaw(t) {
  if (t <= T_OPEN) return 0;
  if (t >= T_INSIDE) return Math.PI / 2;
  return (Math.PI / 2) * smoothstep(T_OPEN, T_INSIDE, t);
}

// The gentle float of the settled camera: a small vertical bob that ramps in
// after 27.6 s and is exactly zero before, so the crossing itself is pure.
function floatY(t) {
  if (t <= T_INSIDE) return 0;
  return 0.05 * Math.sin(1.7 * (t - T_INSIDE)) * smoothstep(T_INSIDE, T_INSIDE + 2, t);
}

// The approach spline value of one channel at time t. `get` picks the channel
// out of a keyframe. Tangents are Catmull-Rom divided differences, except the
// last key (t = 22), whose tangent is the hand-over to the crossing, and the
// first, which is one-sided.
function approachAt(t, get, endTan) {
  const n = KEYS.length;
  let i = 0;
  while (i < n - 2 && KEYS[i + 1][0] < t) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const dt = b[0] - a[0];
  const va = get(a);
  const vb = get(b);
  const tanAt = (k) => {
    if (k === n - 1) return endTan;
    if (k === 0) {
      const q = KEYS[1];
      return (get(q) - va) / (q[0] - a[0]);
    }
    const p = KEYS[k - 1];
    const q = KEYS[k + 1];
    return (get(q) - get(p)) / (q[0] - p[0]);
  };
  return hermite1(t, a[0], b[0], va, vb, tanAt(i), tanAt(i + 1));
}

// Position, yaw and pitch at time t, shared by cameraAt and the tests.
function poseAt(t) {
  if (t <= KEYS[KEYS.length - 1][0]) {
    return {
      pos: [
        approachAt(t, (k) => k[1][0], 20),
        approachAt(t, (k) => k[1][1], 0),
        approachAt(t, (k) => k[1][2], CZ0),
      ],
      yaw: approachAt(t, (k) => k[2], 0),
      pitch: approachAt(t, (k) => k[3], 0),
    };
  }
  // The crossing and the inside: X matches the train exactly.
  return {
    pos: [coachX(t), 34.4 + floatY(t), crossingZ(t)],
    yaw: crossingYaw(t),
    pitch: 0,
  };
}

// The drone's camera at a (possibly fractional) frame. Vertical FOV 55 deg.
export function cameraAt(frame, width = 1280, height = 720) {
  const { pos, yaw, pitch } = poseAt(timeAt(frame));
  const cp = Math.cos(pitch);
  const forward = [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp];
  const target = [pos[0] + forward[0], pos[1] + forward[1], pos[2] + forward[2]];
  return createCamera({ pos, target, fov: 55, width, height });
}