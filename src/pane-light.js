// The light behind the glass of an ordinary coach bay: the lit compartment
// read from outside, as a soft amber pool with a brighter core, a dark
// falloff where the glass meets the gasket, a faint pleated curtain on one
// side, and a broad cool reflection of the snowy ridges with a diagonal sky
// glint over the top third. Everything is a smooth analytic function of the
// wall-local (u, v), the camera angle and the lens distance — no noise, no
// screen-locked grain — so the reflections ride with the view and stay
// consistent across adjacent bays: the centre reads warm, the edges read
// cool, and the fine detail fades out at distance. One shared per-pixel
// function; the caller hoists the frame's constants into `k` and rewrites
// the per-bay ones. No Node imports; browser-safe. No Math.random.

import { smoothstep } from './mathutil.js';

// The gasket falloff: the outer this fraction of the pane darkens, by up to
// this much, so the bay has a depth instead of a flat fill.
const RIM_W = 0.16;
const RIM_DARK = 0.2;

// The pool: warmest at the middle of the pane, a touch below centre where
// the compartment light sits.
const POOL_V = 0.46;

// The cool reflected ridge silhouette starts over the top third of the pane.
const RIDGE_V = 0.64;

/**
 * Shade one pixel of a bay's glass in place.
 *
 * d        the layer's Uint8ClampedArray, row-major, RGBA
 * i4      the index of the pixel's red channel
 * u, v    the pixel's wall-local coordinates: 0 at the pane's left edge,
 *         0 at the sill, 1 at the top of the glass
 * k       the frame's constants:
 *           amt    0..1, how much this bay is engaged (1 when the lens is
 *                  away from the opening pass-through)
 *           ang    the camera's yaw, radians
 *           side   +1 or -1, which side the curtain hangs on (alternate bays)
 *           detail 0..1, how much fine detail survives this bay's distance
 */
export function shadePaneLight(d, i4, u, v, k) {
  if (k.amt <= 0) return;

  let r = d[i4];
  let g = d[i4 + 1];
  let b = d[i4 + 2];

  // The gasket falloff: dark near every edge of the glass, so the bay has a
  // depth instead of a flat fill.
  const eu = Math.min(u, 1 - u);
  const ev = Math.min(v, 1 - v);
  const rim = 1 - smoothstep(RIM_W * 0.5, RIM_W, Math.min(eu, ev));
  if (rim > 0) {
    const dark = RIM_DARK * rim * k.amt;
    r *= 1 - dark;
    g *= 1 - dark;
    b *= 1 - dark;
  }

  // The soft amber pool with a brighter core: the warm centre of the bay.
  const du = u - 0.5;
  const dv = v - POOL_V;
  const d2 = du * du + dv * dv;
  const pool = 1 - smoothstep(0.02, 0.34, d2);
  if (pool > 0) {
    const a = 0.24 * pool * k.amt;
    r += (255 - r) * a;
    g += (208 - g) * a;
    b += (112 - b) * a;
  }
  // The brighter core: the tight heart of the pool, a little whiter.
  const core = 1 - smoothstep(0, 0.02, d2);
  if (core > 0) {
    const a = 0.14 * core * k.amt;
    r += (255 - r) * a;
    g += (224 - g) * a;
    b += (140 - b) * a;
  }

  // The faint pleated curtain, on the side k.side picks. Fine detail, so it
  // fades with distance.
  const side = k.side >= 0 ? 1 : -1;
  const across = side * (u - 0.5); // positive on the curtain's side
  const zone = smoothstep(-0.08, 0.24, across);
  const pleat = 0.5 + 0.5 * Math.sin(u * 14 + side * 1.7);
  const curtain = zone * pleat * 0.09 * k.detail * k.amt;
  if (curtain > 0) {
    r += (198 - r) * curtain;
    g += (203 - g) * curtain;
    b += (212 - b) * curtain;
  }

  // The broad cool reflection over the top third: a snowy ridge silhouette
  // and a diagonal sky glint. It shifts smoothly with the camera angle.
  const top = smoothstep(RIDGE_V - 0.03, RIDGE_V + 0.05, v);
  if (top > 0) {
    // The reflection rides with the view: shift its phase by the yaw.
    const ru = u - k.ang * 0.4;
    // A broad ridge: a smooth, low-frequency curve.
    const ridge = 0.55 + 0.45 * Math.sin(ru * 2.4 + 0.8);
    const cool = top * ridge * 0.15 * k.amt;
    r += (150 - r) * cool;
    g += (175 - g) * cool;
    b += (210 - b) * cool;
    // The diagonal sky glint: a soft bright streak that rides with the view.
    const diag = (u + v) * 0.5 - k.ang * 0.3;
    const glint = 1 - smoothstep(0, 0.16, Math.abs(diag - 0.62));
    const gl = glint * top * 0.28 * k.detail * k.amt;
    r += (236 - r) * gl;
    g += (240 - g) * gl;
    b += (250 - b) * gl;
  }

  d[i4] = r;
  d[i4 + 1] = g;
  d[i4 + 2] = b;
}