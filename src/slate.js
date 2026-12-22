// Smooth rock shading for the cliff and talus faces: continuous moonlit slate
// with fractured strata, shadow cut along the fissures and fine pale snow
// catching on the shelves. A reusable pass turns a batch of triangle faces into
// smoothly shaded ones: every vertex receives the area-weighted average of the
// unit normals of the faces that meet there (keyed by its exact coordinates),
// and every face receives a deterministic per-pixel surface. World-locked and
// deterministic (vnoise / hash2), so nothing crawls between frames and a frame
// always renders the same bytes. No Node imports; browser-safe. No Math.random.

import { clamp, mix, smoothstep } from './mathutil.js';
import { vnoise } from './noise.js';

// Pale snow that catches on the up-facing shelves and the windblown tongues.
// Kept well under the highlight knee so the terrain never clips to white/cyan.
const SLATE_SNOW = [150, 168, 196];
// Tonal span of the strata and the fissure shadow, in 0-255 levels. The slate
// must read with at least 14 distinct levels between its highlights and its
// shadows; these amplitudes keep the visible range comfortably above that.
const STRATA_AMP = 18;
const FISSURE_AMP = 30;
const SNOW_MIX = 0.62;
// The output floor and ceiling: off pure black, off clipped white.
const SLATE_FLOOR = 6;
const SLATE_CEIL = 232;

// The exact-coordinate key of a vertex, so faces that share a point share one
// normal. Shared vertices are built by the same expression, so their coordinate
// strings match exactly.
function key(p) {
  return `${p[0]}|${p[1]}|${p[2]}`;
}

// The per-pixel slate surface, shared by every face in a batch. A pure function
// of the interpolated world position, normal and depth, so it is deterministic
// and continuous across shared edges.
function slateSurface() {
  return (rgb, pos, normal, depth, cam) => {
    const x = pos[0];
    const y = pos[1];
    const z = pos[2];
    // Fine detail fades with distance so the far rock stays calm and the
    // picture does not crawl.
    const fade = clamp(1 - (depth - 60) / 320, 0.12, 1);
    // The portal stays black: across the flat face the slate neither lightens
    // nor details the rock, so the tunnel mouth reads as a dark opening.
    const portal = 1 - smoothstep(4, 9, Math.abs(z));
    const keep = 1 - portal;

    // Two-plus correlated scales of softly broken rock strata, warped in y so
    // the bands wander and never read as vertical bars.
    const strata =
      0.5 * vnoise(y * 0.11 + x * 0.03, z * 0.06 + 1.9) +
      0.32 * vnoise(y * 0.23 + x * 0.07, z * 0.15 + 6.3) +
      0.18 * vnoise(y * 0.5 + x * 0.13, z * 0.33 + 9.1);
    // Fissures: a ridged crease field, darkened along the creases. It wanders
    // with y so there are no pure-black vertical bars.
    const crease =
      1 - Math.abs(2 * vnoise(x * 0.09 + y * 0.05, z * 0.09 + y * 0.03 + 2.7) - 1);
    const fissure = crease * crease * crease;
    // Pale snow on the up-facing shelves, and windblown tongues up the lower
    // bank.
    const up = clamp(normal[1], 0, 1);
    const shelf = up * smoothstep(0.52, 0.8, vnoise(x * 0.11 + 5.5, z * 0.11 + 7.7));
    const low = 1 - smoothstep(2, 26, y);
    const tongue =
      low *
      smoothstep(0.55, 0.82, vnoise(x * 0.07 + 3.3, z * 0.07 + 1.1)) *
      (0.35 + 0.65 * up);
    const snow = clamp(shelf + tongue, 0, 1);

    // Tonal modulation: the strata lighten and darken the rock, the fissures
    // cut shadow into it. Both fade with depth and are kept out of the portal.
    const tone = (strata - 0.5) * 2 * STRATA_AMP * fade * keep;
    const dark = fissure * FISSURE_AMP * fade * keep;
    let r = rgb[0] + tone - dark;
    let g = rgb[1] + tone - dark;
    let b = rgb[2] + tone - dark;
    // Pale snow mixes in over the shelves and the tongues.
    const sm = snow * SNOW_MIX * fade * keep;
    r = mix(r, SLATE_SNOW[0], sm);
    g = mix(g, SLATE_SNOW[1], sm);
    b = mix(b, SLATE_SNOW[2], sm);
    return [
      clamp(r, SLATE_FLOOR, SLATE_CEIL),
      clamp(g, SLATE_FLOOR, SLATE_CEIL),
      clamp(b, SLATE_FLOOR, SLATE_CEIL),
    ];
  };
}

// Turns a batch of triangle faces into smoothly shaded slate. Every vertex gets
// the area-weighted average of the unit normals of the faces that meet there
// (keyed by its exact coordinates), and every face gets the deterministic
// per-pixel surface. The geometry and the face order are not changed; the faces
// are decorated in place and returned.
export function slateFaces(faces) {
  // Accumulate the area-weighted (unnormalised cross product) normals per exact
  // coordinate, so a vertex shared by several faces gets one smooth normal.
  const acc = new Map();
  for (const f of faces) {
    const [a, b, c] = f.pts;
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const p of f.pts) {
      const k = key(p);
      const e = acc.get(k);
      if (e) {
        e[0] += nx;
        e[1] += ny;
        e[2] += nz;
      } else {
        acc.set(k, [nx, ny, nz]);
      }
    }
  }
  const surface = slateSurface();
  for (const f of faces) {
    f.normals = f.pts.map((p) => {
      const e = acc.get(key(p));
      const l = Math.hypot(e[0], e[1], e[2]);
      return [e[0] / l, e[1] / l, e[2] / l];
    });
    f.surface = surface;
  }
  return faces;
}