// The winter valley: the frozen river (a per-pixel ice pass), the left cliff,
// the receding snow peaks, the snowy banks and the evergreen silhouettes.
// The static terrain is built once and cached; the ice is re-evaluated per
// frame because the camera moves. Everything is world-locked and deterministic
// (hash2 / vnoise), so nothing crawls between frames. No Node imports;
// browser-safe. No Math.random.

import { clamp, mix, smoothstep } from './mathutil.js';
import { hash2 } from './color.js';
import { vnoise, fbm } from './noise.js';
import { VISIBLE_MOON_DIR, MOON_DIR } from './sky.js';
import { horizonY } from './camera.js';
import { makeShade } from './lighting.js';
import { hazeFactor } from './haze.js';

// --- palette ---
// The ice is a cold blue that palees with a low-frequency world noise; a broken
// silver reflection runs beneath the visible moon's azimuth; fine tapered leads
// cut dark cracks; scattered drifts lighten. Distance fades the detail and
// blends everything into a cold haze so there is no horizon seam.
const ICE_DEEP = [22, 36, 64];
const ICE_PALE = [100, 128, 166];
const ICE_HAZE = [21, 31, 54];
const ICE_HAZE_DENSITY = 0.0034;
const SILVER = [172, 194, 228];
const SNOW = [206, 219, 237];
const SNOW_CAP = [234, 243, 252]; // luminous peak caps
const ROCK = [100, 118, 142];
const PEAK_ROCK = [64, 78, 100]; // darker body so the caps read as light
const CONIFER = [16, 26, 30];

// The visible moon's horizontal azimuth, for the ice reflection. The reflection
// lies beneath the visible moon, so it follows this direction, not MOON_DIR.
const MOON_AZ = (() => {
  const l = Math.hypot(VISIBLE_MOON_DIR[0], VISIBLE_MOON_DIR[2]);
  return [VISIBLE_MOON_DIR[0] / l, VISIBLE_MOON_DIR[2] / l];
})();

// --- the frozen river (per-pixel ice) ---
// Fills every pixel below the horizon with ice. For each pixel a ray is cast to
// the y=0 plane, giving a world (x, z); the ice colour is a world-locked smooth
// noise there, so it is locked to the ground and never crawls as the drone
// moves. Detail fades with distance and everything blends into a cold haze at
// the horizon. No grid: the noise is per-pixel, not per-quad.
export function drawIce(buf, cam) {
  const { width, height, data } = buf;
  const horizon = horizonY(cam);
  const skyBottom = Math.min(height, Math.max(0, Math.ceil(horizon)));
  const y0 = Math.max(0, Math.floor(horizon));
  if (y0 >= height) return;

  const [fx, fy, fz] = cam.forward;
  const [rx, ry, rz] = cam.right;
  const [ux, uy, uz] = cam.up;
  const focal = cam.focal;
  const w2 = width / 2;
  const h2 = height / 2;
  const [px, py, pz] = cam.pos;
  const [ax, az] = MOON_AZ;

  for (let y = y0; y < height; y++) {
    const vUp = h2 - y;
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      const sx = x - w2;
      const dx = fx * focal + rx * sx + ux * vUp;
      const dy = fy * focal + ry * sx + uy * vUp;
      const dz = fz * focal + rz * sx + uz * vUp;
      const i = row + x * 4;
      if (dy >= 0) {
        // At or above the horizon: only paint where the sky left a gap, so the
        // ice meets the sky with no seam and no base shows through.
        if (y >= skyBottom) {
          data[i] = ICE_HAZE[0];
          data[i + 1] = ICE_HAZE[1];
          data[i + 2] = ICE_HAZE[2];
          data[i + 3] = 255;
        }
        continue;
      }
      const k = -py / dy; // distance factor down to the y = 0 plane
      const wx = px + dx * k;
      const wz = pz + dz * k;
      const hdx = wx - px;
      const hdz = wz - pz;
      const dist = Math.hypot(hdx, hdz);

      // World-locked ice: a low-frequency pale/deep mix plus a medium mottle.
      const n1 = fbm(wx * 0.016, wz * 0.016, 2);
      let r = mix(ICE_DEEP[0], ICE_PALE[0], n1);
      let g = mix(ICE_DEEP[1], ICE_PALE[1], n1);
      let b = mix(ICE_DEEP[2], ICE_PALE[2], n1);
      const mottle = (vnoise(wx * 0.09 + 31.7, wz * 0.09 + 11.3) - 0.5) * 20;
      r += mottle;
      g += mottle;
      b += mottle * 1.3;

      // Detail fades with distance so far ice stays smooth (no aliasing).
      const detail = 1 / (1 + dist * 0.004);

      // Broken silver reflection beneath the visible moon's azimuth. A broad
      // path, so it fades gently with distance rather than with fine detail.
      if (dist > 1) {
        const azDot = (hdx * ax + hdz * az) / dist; // 1 along the moon azimuth
        const band = smoothstep(0.72, 0.99, azDot);
        if (band > 0) {
          const brk = vnoise(wx * 0.05 + 5.1, wz * 0.05 + 2.9);
          const sil = band * (0.4 + 0.6 * brk) * (1 / (1 + dist * 0.002));
          r += SILVER[0] * sil * 1.5;
          g += SILVER[1] * sil * 1.5;
          b += SILVER[2] * sil * 1.5;
        }
      }

      // Fine tapered leads: thin dark cracks where a ridged noise crosses zero.
      const ridge = Math.abs(2 * vnoise(wx * 0.045 + 17.3, wz * 0.045 + 4.1) - 1);
      const lead = (1 - smoothstep(0.0, 0.06, ridge)) * detail;
      if (lead > 0) {
        r -= 38 * lead;
        g -= 30 * lead;
        b -= 18 * lead;
      }

      // Scattered snow drifts.
      const drift = smoothstep(0.62, 0.82, vnoise(wx * 0.033 + 9.4, wz * 0.033 + 6.2));
      if (drift > 0) {
        r += 58 * drift;
        g += 64 * drift;
        b += 76 * drift;
      }

      // Haze to cold blue with distance; the horizon blends into the sky.
      const hf = hazeFactor(dist, ICE_HAZE_DENSITY);
      data[i] = mix(r, ICE_HAZE[0], hf);
      data[i + 1] = mix(g, ICE_HAZE[1], hf);
      data[i + 2] = mix(b, ICE_HAZE[2], hf);
      data[i + 3] = 255;
    }
  }
}

// --- the terrain shade ---
// A directional moon shade tuned so deep shade sits near [9,16,30] and snowy
// ridges near [155,186,219], with distance hazing to blue. Built once.
const VALLEY_ENV = Object.freeze({
  sunDir: MOON_DIR,
  sunColour: [200, 220, 210],
  sunStrength: 0.95,
  skyTop: [34, 44, 72],
  seaBounce: [10, 14, 24],
  haze: [24, 36, 62],
  hazeDensity: 0.0013,
  lights: {},
  points: [],
});

let cachedShade = null;
export function valleyShade() {
  if (!cachedShade) cachedShade = makeShade(VALLEY_ENV);
  return cachedShade;
}

// --- the static terrain (built once, cached) ---
// The left cliff, the receding snow peaks, the snowy banks and the grouped
// evergreen silhouettes. All world-locked and deterministic; none of it moves,
// so it is built a single time and reused every frame.

// The cliff's craggy summit at a given z, in y=75..100: a low undulation plus a
// ridged (jagged) component plus a fine component, so the skyline is irregular
// rather than a sine.
function cliffSummit(z) {
  const jag = 1 - Math.abs(2 * vnoise(z * 0.06, 5.5) - 1);
  const fine = vnoise(z * 0.17, 9.2);
  return 75 + 25 * clamp(0.45 * vnoise(z * 0.03, 7.7) + 0.35 * jag + 0.2 * fine, 0, 1);
}

// The cliff face x at (z, y): flat at x=0 across the portal (|z| < 7) so the
// tunnel portal has a flat face, receding towards -X away from it and as the
// face rises, with a second frequency so the buttress is faceted, not a slab.
function cliffFaceX(z, y) {
  const away = smoothstep(7, 16, Math.abs(z));
  const facet = 0.35 + 0.65 * vnoise(z * 0.09, 3.3);
  return -16 * away * facet * clamp(y / cliffSummit(z), 0, 1);
}

// The left cliff: a craggy dark-slate buttress at x<=0 facing +X, with layered
// ledges and irregular bright snow lips. Built as a triangulated (z, height)
// surface so it is solid with no gaps, plus snow lips on the summit and on a
// few ledges.
function cliffFaces() {
  const faces = [];
  const z0 = -55;
  const z1 = 235;
  const dz = 10;
  const nV = 4;
  for (let z = z0; z < z1; z += dz) {
    const za = z;
    const zb = Math.min(z + dz, z1);
    const sa = cliffSummit(za);
    const sb = cliffSummit(zb);
    for (let j = 0; j < nV; j++) {
      const va = j / nV;
      const vb = (j + 1) / nV;
      const ya0 = va * sa;
      const ya1 = vb * sa;
      const yb0 = va * sb;
      const yb1 = vb * sb;
      const P00 = [cliffFaceX(za, ya0), ya0, za];
      const P01 = [cliffFaceX(za, ya1), ya1, za];
      const P10 = [cliffFaceX(zb, yb0), yb0, zb];
      const P11 = [cliffFaceX(zb, yb1), yb1, zb];
      // Wound so both triangles' normals point +X, towards the camera.
      faces.push({ pts: [P00, P11, P10], colour: ROCK });
      faces.push({ pts: [P00, P01, P11], colour: ROCK });
    }
    // An irregular bright snow lip along this column's summit: a thin shelf
    // facing up, so the moon lights it.
    const lip = 2 + 3.5 * vnoise(z * 0.11, 8.8);
    const sxa = cliffFaceX(za, sa);
    const sxb = cliffFaceX(zb, sb);
    faces.push({
      pts: [[sxa, sa, za], [sxb, sb, zb], [sxb + lip, sb, zb], [sxa + lip, sa, za]],
      colour: SNOW,
    });
  }
  // Layered ledges: horizontal snow shelves, proud of the face and lit from
  // above, over irregular spans. Wound so their normals point up.
  for (const ledgeY of [22, 44, 66]) {
    const span = 70 + 90 * vnoise(ledgeY, 2.2);
    const lz0 = -45 + 60 * vnoise(ledgeY, 1.1);
    const lz1 = lz0 + span;
    const P = 12;
    const xa = cliffFaceX(lz0, ledgeY);
    const xb = cliffFaceX(lz1, ledgeY);
    faces.push({
      pts: [[xa, ledgeY, lz0], [xb, ledgeY, lz1], [xb + P, ledgeY, lz1], [xa + P, ledgeY, lz0]],
      colour: SNOW,
    });
  }
  return faces;
}

// Two or more receding layers of irregular jagged snow peaks at z=150..650.
// Each peak is a dark rock body plus a luminous snow cap a touch in front; the
// apex, width and spacing are all irregular so the skyline is jagged, and the
// moon-side facets catch the light. Kept below the visible moon's elevation so
// they never cover it at t=0.
function peakFaces() {
  const faces = [];
  const layers = [
    { z: 190, hMin: 80, hMax: 128, w: 30, seed: 11 },
    { z: 400, hMin: 95, hMax: 168, w: 50, seed: 22 },
    { z: 620, hMin: 115, hMax: 205, w: 75, seed: 33 },
  ];
  for (const L of layers) {
    let x = -300;
    let k = 0;
    while (x < 660) {
      const h = L.hMin + (L.hMax - L.hMin) * hash2(k, L.seed);
      const w = L.w * (0.6 + 0.8 * hash2(k + 99, L.seed));
      const step = w * (1.05 + 0.9 * hash2(k + 7, L.seed));
      const ox = (hash2(k + 13, L.seed) - 0.5) * w * 0.9;
      const oz = (hash2(k + 29, L.seed) - 0.5) * w * 0.5;
      // Rock body, dark, wound so its normal faces the camera (-Z).
      faces.push({
        pts: [[x + w, 0, L.z], [x - w, 0, L.z], [x + ox, h, L.z + oz]],
        colour: PEAK_ROCK,
      });
      // Luminous snow cap: exactly the body's cross-section at the snow line up
      // to the apex, a touch in front so the painter puts it on top.
      const cy = h * 0.5;
      const f = 0.5;
      const bl = [x - w + f * (ox + w), cy, L.z + f * oz - 0.6];
      const br = [x + w + f * (ox - w), cy, L.z + f * oz - 0.6];
      faces.push({
        pts: [br, bl, [x + ox, h + 0.5, L.z + oz - 0.6]],
        colour: SNOW_CAP,
      });
      x += step;
      k++;
    }
  }
  return faces;
}

// Snowy banks: small local mounds of snow in clusters along the river's far
// edge and the cliff foot, not a continuous band. The top faces up so the moon
// lights it.
function bankFaces() {
  const faces = [];
  const clusters = [[-20, 22], [120, 30], [260, 40], [380, 26], [60, 62]];
  let i = 0;
  for (const [cx, cz] of clusters) {
    for (let m = 0; m < 5; m++) {
      const h1 = hash2(i, 404);
      const h2 = hash2(i, 505);
      const x = cx + (h1 - 0.5) * 60;
      const z = cz + (h2 - 0.5) * 24;
      const w = 6 + 9 * h2;
      const hgt = 0.6 + 1.2 * h1;
      const d = 5 + 4 * h1;
      // A horizontal snow top facing up, wound so its normal points +Y.
      faces.push({
        pts: [[x - w, hgt, z], [x - w, hgt, z + d], [x + w, hgt, z + d], [x + w, hgt, z]],
        colour: SNOW,
      });
      i++;
    }
  }
  return faces;
}

// Grouped evergreen clusters of varied heights, at least 80 trees, kept clear
// of the approach corridor (x>0, z<0). Placed on the far river bank and the
// cliff foot. Each tree is two stacked dark triangles facing +X.
function coniferFaces() {
  const faces = [];
  const clusters = [[-35, 45], [45, 65], [150, 55], [255, 75], [350, 50], [-50, 130], [100, 100]];
  for (let c = 0; c < clusters.length; c++) {
    const [cx, cz] = clusters[c];
    for (let m = 0; m < 13; m++) {
      const g = c * 100 + m;
      const h1 = hash2(g, 101);
      const h2 = hash2(g, 202);
      const h3 = hash2(g, 303);
      const x = cx + (h1 - 0.5) * 55;
      const z = cz + (h2 - 0.5) * 45;
      if (x > 0 && z < 0) continue; // keep the approach corridor clear
      const hgt = 7 + 9 * h3;
      const wdt = hgt * (0.6 + 0.25 * h1);
      const y1 = hgt * 0.6;
      faces.push({ pts: [[x, 0, z + wdt], [x, 0, z - wdt], [x, y1, z]], colour: CONIFER });
      faces.push({ pts: [[x, y1 - 1, z + wdt * 0.72], [x, y1 - 1, z - wdt * 0.72], [x, hgt, z]], colour: CONIFER });
    }
  }
  return faces;
}

let cachedFaces = null;
export function valleyFaces() {
  if (!cachedFaces) {
    cachedFaces = [].concat(cliffFaces(), peakFaces(), bankFaces(), coniferFaces());
  }
  return cachedFaces;
}