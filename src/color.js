// Colour helpers. Colours are [r, g, b] arrays of numbers 0..255 (floats
// allowed until written). No Node imports; browser-safe. No Math.random:
// everything is repeatable.

import { clamp } from './mathutil.js';

// Linear mix of two colours; t is clamped to 0..1.
export function mixColor(a, b, t) {
  t = clamp(t, 0, 1);
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

// gradient(stops, t): stops is [[t0, colour0], [t1, colour1], ...] sorted by
// t. Returns the mixed colour; clamps before the first and after the last
// stop.
export function gradient(stops, t) {
  if (t <= stops[0][0]) return stops[0][1].slice();
  const last = stops[stops.length - 1];
  if (t >= last[0]) return last[1].slice();
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (t <= t1) return mixColor(c0, c1, (t - t0) / (t1 - t0));
  }
  return last[1].slice();
}

// Deterministic pseudo-random number in [0, 1) from two integers.
export function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}