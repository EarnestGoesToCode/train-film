// Smooth, deterministic value noise for the world. Every value is a pure
// function of its integer cell via hash2 (color.js): no Math.random, no state,
// so a frame always renders the same bytes and nothing crawls between frames.
// No Node imports; browser-safe.

import { hash2 } from './color.js';

// The cubic fade used to weight the four cell hashes. It is the smoothstep
// cubic t*t*(3-2t): zero slope at both cell edges, so the interpolated surface
// is continuous and smooth across cell boundaries (no seams, no creases).
function fade(t) {
  return t * t * (3 - 2 * t);
}

// Value noise at world (x, z), in 0..1. The four surrounding cell hashes are
// mixed with the cubic fade. Neighbouring cells share their corner hashes, so
// the field is continuous everywhere and deterministic for a given input.
export function vnoise(x, z) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const u = fade(x - xi);
  const v = fade(z - zi);
  const a = hash2(xi, zi);
  const b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1);
  const d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// Fractal sum of vnoise: `octaves` layers at doubling frequency and halving
// amplitude, normalised back to 0..1. World-locked and deterministic; used for
// the ice and the terrain so detail has structure instead of a single scale.
export function fbm(x, z, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(x * freq, z * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}