// The winter valley: the frozen river (a per-pixel ice pass), the left cliff
// with a closing return, continuous receding ridgelines, the snowy banks and
// the crossed-triangle evergreen silhouettes. The static terrain is built once
// and cached; the ice is re-evaluated per frame because the camera moves.
// Everything is world-locked and deterministic (hash2 / vnoise), so nothing
// crawls between frames. No Node imports; browser-safe. No Math.random.

import { clamp, mix, smoothstep } from './mathutil.js';
import { hash2 } from './color.js';
import { vnoise, fbm } from './noise.js';
import { VISIBLE_MOON_DIR, MOON_DIR } from './sky.js';
import { horizonY } from './camera.js';
import { makeShade } from './lighting.js';
import { hazeFactor } from './haze.js';
import { normalize } from './vec3.js';
import { slateFaces } from './slate.js';

// --- palette ---
// The ice is a cold blue that pales with a low-frequency world noise; a broken
// silver reflection runs beneath the visible moon's azimuth; fine tapered leads
// cut dark cracks; scattered drifts lighten. Distance fades the detail and
// blends everything into a cold haze so there is no horizon seam.
const ICE_DEEP = [22, 36, 64];
const ICE_PALE = [100, 128, 166];
const ICE_HAZE = [21, 31, 54];
const ICE_HAZE_DENSITY = 0.0034;
const SILVER = [172, 194, 228];
const SNOW = [176, 196, 222]; // summit lips, toned so they never clip
const SNOW_CAP = [210, 226, 244]; // luminous peak caps (kept below the cap)
const ROCK = [100, 118, 142];
const PEAK_ROCK = [64, 78, 100]; // darker body so the caps read as light
// Ridge facets: lit snow reads a cold blue after shade+haze; the dark facets
// are cold slate so the light/dark facets read angularly. Each layer is tinted
// so the receding ridges read as clearly separated dark / mid / pale bands.
const RIDGE_SNOW = [206, 220, 238];
const RIDGE_DARK = [44, 56, 78];
const RIDGE_PALE = [150, 170, 200]; // what the farthest layer fades towards
// Scaled by ~0.65 from [150,172,202]: the up-facing bank stays cold without
// the cyan glare.
const BANK_SNOW = [98, 112, 131];
const RETURN_ROCK = [46, 58, 78]; // shadowed slate for the closing return
// The return wall's own surface palette: shadowed slate at the foot blending
// into cold snow at the crest, with a moonlit lip on the broken skyline.
const RETURN_SLATE = [17, 24, 43];
const RETURN_SNOW = [69, 87, 119];
const RETURN_LIP = [128, 150, 184];
// Outcrop materials: a thin blue snow crust on top, dark tapered rock under.
export const LEDGE_SNOW = [168, 190, 214]; // the crust, aimed to read ~[112,146,185]
export const LEDGE_ROCK = [42, 52, 70]; // the tapered underside and front rim
const CREVICE = [14, 20, 32]; // vertical cracks cut into the dark cliff
const SEAM = [118, 138, 166]; // fine irregular snow seams in the cliff
const CONIFER = [16, 26, 30];
// Talus skirt materials: a lighter slate than the return wall, with thin snow
// streaks running down the slope.
const TALUS_SLAB = [88, 104, 128];
const TALUS_STREAK = [158, 178, 206];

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

      // Broken silver reflection beneath the visible moon's azimuth. Narrowed
      // so it is a path, not a puddle, and modulated by finer elongated ripples
      // in world z so it breaks up on the ice.
      if (dist > 1) {
        const azDot = (hdx * ax + hdz * az) / dist; // 1 along the moon azimuth
        const band = smoothstep(0.86, 0.99, azDot);
        if (band > 0) {
          const brk = vnoise(wx * 0.05 + 5.1, wz * 0.05 + 2.9);
          const rip = vnoise(wx * 0.03 + 7.7, wz * 0.35 + 3.3);
          const sil =
            band * (0.4 + 0.6 * brk) * (0.55 + 0.45 * rip) * (1 / (1 + dist * 0.002));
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
// ridges stay a readable cold blue, with distance hazing to blue. Built once.
// A highlight cap compresses any channel above a knee so no snow or shelf ever
// clips to flat white or cyan; lit ledges aim for [112,146,185].
const VALLEY_ENV = Object.freeze({
  sunDir: MOON_DIR,
  sunColour: [196, 220, 246],
  sunStrength: 1.0,
  skyTop: [34, 44, 72],
  seaBounce: [10, 14, 24],
  haze: [24, 36, 62],
  hazeDensity: 0.0013,
  lights: {},
  points: [],
});

// The highlight knee and the compression above it. Nothing on the terrain is
// allowed to reach 255: above the knee a channel is squeezed hard towards the
// cap, so clipped white / cyan patches cannot appear.
const HIGHLIGHT_KNEE = 205;
const HIGHLIGHT_SLACK = 0.14;

function capChannel(v) {
  if (v <= HIGHLIGHT_KNEE) return v;
  return HIGHLIGHT_KNEE + (v - HIGHLIGHT_KNEE) * HIGHLIGHT_SLACK;
}

let cachedShade = null;
export function valleyShade() {
  if (!cachedShade) {
    const base = makeShade(VALLEY_ENV);
    cachedShade = (face, normal, centre, depth) => {
      const c = base(face, normal, centre, depth);
      return [capChannel(c[0]), capChannel(c[1]), capChannel(c[2])];
    };
  }
  return cachedShade;
}

// --- the static terrain (built once, cached) ---
// The left cliff and its closing return, the receding ridgelines, the snowy
// banks and the grouped evergreen silhouettes. All world-locked and
// deterministic; none of it moves, so it is built a single time and reused
// every frame.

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
export function cliffFaceX(z, y) {
  const away = smoothstep(7, 16, Math.abs(z));
  const facet = 0.35 + 0.65 * vnoise(z * 0.09, 3.3);
  return -16 * away * facet * clamp(y / cliffSummit(z), 0, 1);
}

// The left cliff: a craggy dark-slate buttress at x<=0 facing +X, with layered
// ledges and irregular bright snow lips. Built as a triangulated (z, height)
// surface so it is solid with no gaps, plus snow lips on the summit and on a
// few ledges, plus vertical crevices and fine snow seams in the dark face.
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
  addCliffDetail(faces);
  // Smooth slate over the rock: one shared unit normal per vertex and a
  // deterministic per-pixel surface, so the buttress reads as fractured rock
  // instead of hard triangular stripes. Geometry and face order unchanged.
  slateFaces(faces.filter((f) => f.colour === ROCK));
  return faces;
}

// Vertical crevices and fine irregular snow seams in the dark cliff face. Each
// is a thin quad a touch proud of the wall (and sorted in front of it) so it
// reads as a crack or a seam rather than z-fighting with the face.
function addCliffDetail(faces) {
  let guard = 0;
  for (let z = -42; z < 224 && guard < 40; z += 8, guard++) {
    const h = hash2(Math.round(z), 71);
    if (h < 0.35) continue;
    const y0 = 6 + 58 * hash2(Math.round(z), 73);
    const y1 = y0 + 8 + 16 * hash2(Math.round(z), 79);
    const w = 0.4 + 0.8 * hash2(Math.round(z), 83);
    const f0 = cliffFaceX(z, y0) + 0.06;
    const f1 = cliffFaceX(z, y1) + 0.06;
    // A dark vertical crevice, wound for a +X normal.
    faces.push({
      pts: [[f0, y0, z - w], [f1, y1, z - w], [f1, y1, z + w], [f0, y0, z + w]],
      colour: CREVICE,
      sortBias: 0.6,
    });
    // A fine snow seam beside it, thinner and brighter.
    if (hash2(Math.round(z), 89) > 0.5) {
      const s0 = cliffFaceX(z, y0 + 3) + 0.08;
      const s1 = cliffFaceX(z, y1 - 2) + 0.08;
      const sw = 0.18 + 0.3 * hash2(Math.round(z), 97);
      faces.push({
        pts: [[s0, y0 + 3, z + w + 1.5], [s1, y1 - 2, z + w + 1.5],
              [s1, y1 - 2, z + w + 1.5 + sw], [s0, y0 + 3, z + w + 1.5 + sw]],
        colour: SEAM,
        sortBias: 0.7,
      });
    }
  }
}

// The cliff's near end, closed so it is not a freestanding sheet: a -Z facing
// return wall at z=-55 extending 350 m towards -X. One continuous surface
// spans both the rock body and the snowy summit band, so the old dividing
// edge between the two flat bands is invisible; the crest rolls with smooth
// multi-scale noise and is broken against the sky rather than a clean box
// edge. A sloping snowy talus grounds the base, and the foot sits in a
// snowbank with clustered firs and a varied ice edge. Wound so its normals
// point -Z, towards the opening camera.
function cliffReturn() {
  const faces = [];
  const zEnd = -55;
  const x0 = 0;
  const x1 = -350;
  const dx = 5;
  const summit = cliffSummit(zEnd);
  const topAt = (x) => {
    // Sloped summit: full height at the cliff face, falling towards -X. The
    // crest is rolled by smooth multi-scale value noise at 18 m and 45 m, so
    // steep changes are rounded off and the skyline reads as a naturally
    // broken ridge; it is anchored to the cliff summit at x = 0, so the
    // corner connection with the cliff is preserved.
    const fall = smoothstep(x1, -20, x);
    const roll =
      0.55 * vnoise(x / 18 + 4.2, 6.1) +
      0.45 * vnoise(x / 45 + 1.7, 2.9);
    const anchor = smoothstep(-40, -6, x);
    const crest = summit * (0.25 + 0.75 * fall) * (0.82 + 0.36 * roll);
    return Math.max(2, crest * (1 - anchor) + summit * anchor);
  };
  // One continuous surface over both quads: the colour is a pure function of
  // the world position and depth, so it never cares which quad a pixel came
  // from and the old rock/snow dividing edge cannot show. Shadowed slate
  // blends into cold snow across a 10-16 m feathered band around 70% of the
  // local summit, modulated by soft vertical gullies, varied tongues of snow
  // and a moonlit lip on the crest. vnoise is anchored at three scales and
  // the detail fades with distance.
  const wallSurface = (rgb, pos, normal, depth) => {
    const x = pos[0];
    const y = pos[1];
    const fade = clamp(1 - (depth - 60) / 320, 0.15, 1);
    const near = 0.35 + 0.65 * fade;
    // Three anchored noise scales: 45 m for the broad band, 18 m for the
    // gullies (warped slightly in y so they are not pure stripes), 9 m for
    // the tongues and the lip.
    const n45 = vnoise(x / 45 + 8.8, 3.7);
    const n18 = vnoise(x / 18 + 2.2 + y * 0.006, 5.3);
    const n9 = vnoise(x / 9 + 6.4, 1.8);
    const t = topAt(x);
    const band = 10 + 6 * n45;
    const line = 0.7 * t + (n18 - 0.5) * 6;
    const tongue = smoothstep(0.58, 0.85, n9) * (0.05 * t + 3 * n45);
    const snow = smoothstep(line - band * 0.5 - tongue, line + band * 0.5, y);
    // Shadowed slate into cold snow across the feathered band.
    let r = mix(RETURN_SLATE[0], RETURN_SNOW[0], snow);
    let g = mix(RETURN_SLATE[1], RETURN_SNOW[1], snow);
    let b = mix(RETURN_SLATE[2], RETURN_SNOW[2], snow);
    // Soft vertical gullies, cut only into the rock.
    const gully = (1 - smoothstep(0.25, 0.75, n18)) * (1 - snow) * near;
    r -= 12 * gully;
    g -= 14 * gully;
    b -= 16 * gully;
    // Varied crust and tint on the snow, so the tongues are not flat.
    const crust = (n9 - 0.5) * 16 * snow * near;
    const tint = (n45 - 0.5) * 8 * snow;
    r += crust + tint;
    g += crust * 1.1 + tint;
    b += crust * 1.2 + tint;
    // Moonlit lip: the crest catches the moon, brightest just under the
    // summit and fading into the snow below.
    const lip = smoothstep(t - 8, t - 1.5, y) * (0.45 + 0.55 * n9) * fade;
    r = mix(r, RETURN_LIP[0], 0.55 * lip);
    g = mix(g, RETURN_LIP[1], 0.55 * lip);
    b = mix(b, RETURN_LIP[2], 0.55 * lip);
    // Haze to cold blue with distance, as the shaded terrain gets.
    const hf = hazeFactor(depth, VALLEY_ENV.hazeDensity);
    r = mix(r, VALLEY_ENV.haze[0], hf);
    g = mix(g, VALLEY_ENV.haze[1], hf);
    b = mix(b, VALLEY_ENV.haze[2], hf);
    return [clamp(r, 4, 232), clamp(g, 4, 232), clamp(b, 4, 232)];
  };
  const wallNormals = [[0, 0, -1], [0, 0, -1], [0, 0, -1], [0, 0, -1]];
  for (let x = x1; x < x0; x += dx) {
    const xa = x;
    const xb = Math.min(x + dx, x0);
    const ta = topAt(xa);
    const tb = topAt(xb);
    const snowA = Math.min(ta, ta * 0.7 + 3);
    const snowB = Math.min(tb, tb * 0.7 + 3);
    // The rock body and the snowy summit band keep their geometry, but both
    // quads carry the same unit normals and the same continuous surface.
    faces.push({
      pts: [[xb, 0, zEnd], [xa, 0, zEnd], [xa, snowA, zEnd], [xb, snowB, zEnd]],
      colour: RETURN_ROCK,
      normals: wallNormals,
      surface: wallSurface,
    });
    faces.push({
      pts: [[xb, snowB, zEnd], [xa, snowA, zEnd], [xa, ta, zEnd], [xb, tb, zEnd]],
      colour: SNOW,
      normals: wallNormals,
      surface: wallSurface,
    });
    // A sloping snowy talus at the base, leaning out towards the camera so the
    // foot of the wall is grounded rather than a hard 90-degree corner. Wound
    // like the bank top so its normal points up and towards the camera.
    const tal = 1.5 + 3.5 * vnoise(x * 0.07, 4.9);
    faces.push({
      pts: [[xa, 0, zEnd - 2.5], [xa, tal, zEnd], [xb, tal, zEnd], [xb, 0, zEnd - 2.5]],
      colour: BANK_SNOW,
    });
  }
  addTalusSkirt(faces);
  addFootBank(faces, zEnd);
  return faces;
}

// The talus skirt: one continuous, low sloping rock skirt tying the return
// corner to both walls. A single shared sequence of profiles, each a ground
// base (x, z) and a wall point (x, z) at height h, runs from the return wall
// round the corner onto the cliff face. Adjoining profiles are triangulated
// with shared vertices, so the skirt is one connected surface — not slabs.
// Wound so every outward face points towards +X or -Z and up, towards the
// opening camera. Thin snow streaks run down the slope.
const TALUS_PROFILES = [
  { base: [-55, -68], wall: [-55, -55], h: 9 },
  { base: [-30, -70], wall: [-30, -55], h: 15 },
  { base: [-12, -73], wall: [-12, -55], h: 24 },
  { base: [4, -70], wall: [-4, -55], h: 32 },
  { base: [13, -57], wall: [-2, -52], h: 35 },
  { base: [14, -42], wall: [-2, -42], h: 22 },
  { base: [10, -29], wall: [-2, -29], h: 13 },
  { base: [3, -14], wall: [-1, -14], h: 5 },
];

function addTalusSkirt(faces) {
  const n = TALUS_PROFILES.length;
  for (let i = 0; i < n - 1; i++) {
    const a = TALUS_PROFILES[i];
    const b = TALUS_PROFILES[i + 1];
    const B0 = [a.base[0], 0, a.base[1]];
    const W0 = [a.wall[0], a.h, a.wall[1]];
    const W1 = [b.wall[0], b.h, b.wall[1]];
    const B1 = [b.base[0], 0, b.base[1]];
    // Two triangles wound so the normal points outward (+X or -Z) and up.
    faces.push({ pts: [B0, W0, W1], colour: TALUS_SLAB });
    faces.push({ pts: [B0, W1, B1], colour: TALUS_SLAB });
    // A thin snow streak down the slope, sharing the wall edge so it stays
    // connected to the skirt; a sortBias keeps it proud of the slate.
    if (hash2(i, 401) > 0.45) {
      const f = 0.4 + 0.3 * hash2(i, 409);
      const P0 = [
        W0[0] + (B0[0] - W0[0]) * f,
        W0[1] + (B0[1] - W0[1]) * f,
        W0[2] + (B0[2] - W0[2]) * f,
      ];
      const P1 = [
        W1[0] + (B1[0] - W1[0]) * f,
        W1[1] + (B1[1] - W1[1]) * f,
        W1[2] + (B1[2] - W1[2]) * f,
      ];
      faces.push({
        pts: [W0, W1, P1, P0],
        colour: TALUS_STREAK,
        sortBias: 0.7,
      });
    }
  }
  // Smooth slate over the slabs, same pass as the cliff: shared unit normals
  // and a deterministic per-pixel surface. Streaks and snow keep their own
  // colours; geometry and face order unchanged.
  slateFaces(faces.filter((f) => f.colour === TALUS_SLAB));
}

// A snowbank with clustered dark firs and a varied ice edge grounding the foot
// of the return, so the corner sits on snow rather than in open water. Kept
// clear of the sightline to the tunnel (which is far to the right at x~0).
function addFootBank(faces, zEnd) {
  const zf = zEnd - 4;
  // The bank mound: an up-facing top (bankFaces pattern) plus a front lip at
  // zf-3 (body pattern, -Z), with a varied height so the ice edge is irregular.
  for (let x = -150; x < 0; x += 18) {
    const xa = x;
    const xb = Math.min(x + 18, 0);
    const ha = 1.2 + 2.6 * vnoise(xa * 0.06, 3.1);
    const hb = 1.2 + 2.6 * vnoise(xb * 0.06, 3.1);
    faces.push({
      pts: [[xa, ha, zf - 3], [xa, hb, zf + 3], [xb, hb, zf + 3], [xb, ha, zf - 3]],
      colour: BANK_SNOW,
    });
    // The shore: the bank slopes down to the ice and the waterline wanders
    // +-5 m, so the join is a sloping shore rather than a straight dark lip.
    const zsa = zf - 3 + (hash2(Math.round(xa), 307) - 0.5) * 10;
    const zsb = zf - 3 + (hash2(Math.round(xb), 307) - 0.5) * 10;
    faces.push({
      pts: [[xa, ha, zf - 3], [xb, hb, zf - 3], [xb, 0, zsb], [xa, 0, zsa]],
      colour: BANK_SNOW,
    });
  }
  // Clustered dark firs on the bank.
  for (let m = 0; m < 10; m++) {
    const x = -140 + 140 * hash2(m, 121);
    const z = zf + (hash2(m, 127) - 0.5) * 4;
    const base = 1.2 + 2.6 * vnoise(x * 0.06, 3.1);
    const hgt = 6 + 8 * hash2(m, 131);
    const w = 0.2 * hgt;
    const tiers = [
      [0.0, 0.55, w],
      [0.35, 0.8, w * 0.75],
      [0.6, 1.0, w * 0.5],
    ];
    for (const [f0, f1, tw] of tiers) {
      const y0 = base + f0 * hgt;
      const y1 = base + f1 * hgt;
      faces.push({
        pts: [[x + tw, y0, z], [x - tw, y0, z], [x, y1, z]],
        colour: CONIFER,
      });
      faces.push({
        pts: [[x, y0, z + tw], [x, y0, z - tw], [x, y1, z]],
        colour: CONIFER,
      });
    }
  }
}

// Exported so the test can inspect the same faces the renderer draws.
export function talusSkirtFaces() {
  const faces = [];
  addTalusSkirt(faces);
  return faces;
}

export function footBankFaces(zEnd = -55) {
  const faces = [];
  addFootBank(faces, zEnd);
  return faces;
}

// Irregular connected rock outcrops rooted in the cliff: broken correlated runs
// of tapered dark rock ledges with thin jagged blue snow crusts, projecting a
// little from the face, with a dark underside descending to the wall so they
// read from below as well as above. Clear of the portal zone. Exported so the
// test can inspect the same faces the renderer draws.
export function outcropFaces() {
  const faces = [];
  const z0 = -48;
  const z1 = 168;
  let z = z0;
  let guard = 0;
  while (z < z1 && guard++ < 48) {
    const rs = Math.round(z * 2);
    // The run: an elevation band and a length; segments within a run share the
    // band (correlated) with a small drift so they read connected.
    const runY = 8 + 68 * hash2(rs, 61);
    const runLen = 7 + 16 * hash2(rs, 67);
    const zRun = Math.min(z + runLen, z1);
    const nSeg = 2 + Math.floor(2 * hash2(rs, 71)); // 2..3 connected segments
    const segLen = (zRun - z) / nSeg;
    for (let s = 0; s < nSeg && z < zRun; s++) {
      const za = z + s * segLen;
      const zb = Math.min(za + segLen, zRun);
      const y = clamp(runY + (hash2(rs + s, 83) - 0.5) * 6, 8, 76);
      const seed = rs + s;
      const proj = 1 + 4 * hash2(seed, 97); // 1..5 m proud of the face
      const under = 3 + 7 * hash2(seed, 101); // 3..10 m descent to the wall
      const crust = 0.25 + 0.65 * hash2(seed, 103); // 0.25..0.9 m thick
      // Portal clearance: no shelf (whole outcrop span) across |z|<9 at
      // y=26..45.
      if (zb > -9 && za < 9 && y + crust >= 26 && y - under <= 45) continue;
      pushOutcrop(faces, za, zb, y, proj, under, crust);
    }
    z = zRun + 3 + 8 * hash2(Math.round(zRun * 2), 89);
  }
  return faces;
}

// One outcrop segment: an up-facing snow crust, a dark tapered underside
// descending to the wall, and a dark front rim. Wound so the crust reads from
// above and the underside from below. The wall-side vertices sit exactly on
// cliffFaceX at their own height, so the outcrop is rooted in the cliff.
function pushOutcrop(faces, za, zb, y, proj, under, crust) {
  const yc = y + crust;
  const yb = y - under;
  const wac = cliffFaceX(za, yc);
  const wbc = cliffFaceX(zb, yc);
  const wab = cliffFaceX(za, yb);
  const wbb = cliffFaceX(zb, yb);
  // Top snow crust (up-facing).
  faces.push({
    pts: [[wac, yc, za], [wbc, yc, zb], [wbc + proj, yc, zb], [wac + proj, yc, za]],
    colour: LEDGE_SNOW,
  });
  // Dark tapered underside (down and out-facing), descending to the wall.
  faces.push({
    pts: [[wac + proj, y, za], [wbc + proj, y, zb], [wbb, yb, zb], [wab, yb, za]],
    colour: LEDGE_ROCK,
  });
  // Dark front rim (out-facing).
  faces.push({
    pts: [[wac + proj, yc, za], [wbc + proj, yc, zb], [wbc + proj, y, zb], [wac + proj, y, za]],
    colour: LEDGE_ROCK,
  });
}

// Two or more receding layers of continuous snow ridgelines, toned so they
// read as clearly separated dark / mid / pale bands with stronger atmospheric
// haze instead of washed-out flat white. Each layer is one ridgeline sampled
// every ~5 m across x=-900..850 and shaded smoothly: every vertex carries one
// shared unit normal (the area-weighted average of the triangles meeting
// there), which the renderer interpolates perspective-correctly per pixel,
// and the snowline is a shaped per-pixel gradient (face.surface) instead of a
// geometric edge between tinted triangles. One slow world-space noise sample
// per pixel wanders the snowline and carries a faint brightness mottle, so
// there are no per-triangle tints, no vertical stripes and no abrupt steps.
// depthTest opts every ridge triangle into the renderer's z-buffer. Heights
// are kept below the visible moon's elevation so they never cover it at t=0.
function ridgeFaces() {
  const faces = [];
  const layers = [
    { z: 190, hMin: 40, hMax: 115, seed: 11, snowK: 0.62, darkK: 0.6, pale: 0.0 },
    { z: 400, hMin: 65, hMax: 165, seed: 22, snowK: 0.8, darkK: 0.8, pale: 0.35 },
    { z: 620, hMin: 115, hMax: 205, seed: 33, snowK: 0.95, darkK: 0.95, pale: 0.7 },
  ];
  for (const L of layers) {
    const step = 5;
    // Column x: a 5 m grid jittered by up to 4 m with smooth noise, kept at
    // least 1.5 m apart so no column folds past its neighbour. The jitter
    // breaks the regular vertical rectangles of a plain grid.
    const xs = [];
    for (let x = -900; x <= 850; x += step) {
      const jitter = (vnoise(x * 0.05, L.seed + 7) - 0.5) * 8;
      const prev = xs.length ? xs[xs.length - 1] : -Infinity;
      xs.push(Math.max(x + jitter, prev + 1.5));
    }
    // Elevation from three frequencies: a ridged low, a medium, a fine.
    const hAt = (x) => {
      const r1 = 1 - Math.abs(2 * vnoise(x * 0.004, L.seed) - 1);
      const n2 = vnoise(x * 0.011, L.seed + 1);
      const n3 = vnoise(x * 0.03, L.seed + 2);
      const e = clamp(0.55 * r1 + 0.3 * n2 + 0.15 * n3, 0, 1);
      return L.hMin + (L.hMax - L.hMin) * e;
    };
    // The snowline fraction: a ridged tongue wandering with x, so the snow
    // descends irregular distances down the slope.
    const snowFracAt = (x) => {
      const tongue = 1 - Math.abs(2 * vnoise(x * 0.02, L.seed + 9) - 1);
      return clamp(0.28 + 0.5 * tongue, 0.25, 0.82);
    };
    // One shared vertex triple per column.
    const cols = xs.map((x) => {
      const h = hAt(x);
      return {
        foot: [x, 0, L.z - 65],
        snow: [x, h * snowFracAt(x), L.z - 23 + vnoise(x * 0.035 + 4.4, L.seed + 13) * 12],
        crest: [x, h, L.z],
      };
    });
    // Per-layer tints: the snow is scaled and faded towards the pale band; the
    // dark facets are scaled so the near layer reads darkest. One tint per
    // layer, nothing per triangle.
    const snowBase = mixCol(scaled(RIDGE_SNOW, L.snowK), RIDGE_PALE, L.pale);
    const darkBase = scaled(RIDGE_DARK, L.darkK);
    // Each neighbouring pair is joined by four triangles, wound so every
    // normal points up and towards the camera: two dark under the snowline,
    // two snowy above. Every vertex collects the area-weighted normals of the
    // triangles that meet there, so the fold at the snowline and the columns
    // blend into one smooth surface.
    const acc = new Map();
    const tris = [];
    const addTri = (pts, colour) => {
      const [a, b, c] = pts;
      const ux = b[0] - a[0];
      const uy = b[1] - a[1];
      const uz = b[2] - a[2];
      const vx = c[0] - a[0];
      const vy = c[1] - a[1];
      const vz = c[2] - a[2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      tris.push({ pts, colour });
      for (const v of pts) {
        const e = acc.get(v);
        if (e) {
          e[0] += nx;
          e[1] += ny;
          e[2] += nz;
        } else {
          acc.set(v, [nx, ny, nz]);
        }
      }
    };
    for (let i = 0; i < cols.length - 1; i++) {
      const A = cols[i];
      const B = cols[i + 1];
      addTri([A.foot, A.snow, B.snow], darkBase);
      addTri([A.foot, B.snow, B.foot], darkBase);
      addTri([A.snow, A.crest, B.snow], snowBase);
      addTri([A.crest, B.crest, B.snow], snowBase);
    }
    // The per-pixel snow: the snowline height is interpolated between columns
    // and wandered by one slow world noise sample, which also carries a faint
    // brightness mottle. Each triangle's surface mixes its own shaded colour
    // towards the OTHER material's shaded colour with a weight that is the
    // same continuous function of position on both sides of the geometric
    // snowline (t on the rock triangles, 1 - t on the snow ones), so the
    // picture is continuous everywhere: no step where the triangles change
    // material, no abrupt snowline, no vertical stripes.
    const snowYs = cols.map((c) => c.snow[1]);
    const xFirst = xs[0];
    const lastCol = snowYs.length - 2;
    const lit = ridgeLitShade();
    const surfaceFor = (otherBase, towardSnow) => (rgb, pos, normal, depth) => {
      const v = vnoise(pos[0] * 0.02 + L.seed, pos[2] * 0.02 + 3.1);
      // One extra world-locked, medium-scale ridged signal: a restrained
      // tonal detail of about +/-6 levels, continuous rather than speckled,
      // graded to blue with distance so the far snow stays calm.
      const detail =
        (vnoise(pos[0] * 0.013 + L.seed * 0.7 + 4.2, pos[2] * 0.013 + 8.3) -
          0.5) *
        12 *
        clamp(1.25 - depth / 560, 0, 1);
      const u = (pos[0] - xFirst) / step;
      let i = Math.floor(u);
      if (i < 0) i = 0;
      if (i > lastCol) i = lastCol;
      const snowY =
        snowYs[i] + (snowYs[i + 1] - snowYs[i]) * (u - i) + (v - 0.5) * 7;
      // The band widens where the snowline is steep, so the gradient keeps a
      // similar on-screen width everywhere: a fixed 10 m band across a
      // snowline that falls 3 m per metre of x would be a four-pixel step.
      const slope = Math.abs(snowYs[i + 1] - snowYs[i]) / step;
      const half = 5 + 6 * Math.min(slope, 3.5);
      const t = smoothstep(snowY - half, snowY + half, pos[1]);
      // Rock triangles fade into snow by t; snow triangles into rock by 1-t.
      if (towardSnow ? t <= 0 : t >= 1) {
        const m = 1 + (v - 0.5) * 0.07;
        return [
          capChannel(rgb[0] * m + detail),
          capChannel(rgb[1] * m + detail),
          capChannel(rgb[2] * m + detail),
        ];
      }
      const w = towardSnow ? t : 1 - t;
      const c = lit({ colour: otherBase }, normal, pos, depth);
      const m = 1 + (v - 0.5) * 0.07;
      return [
        capChannel(mix(rgb[0] * m + detail, capChannel(c[0]) * m, w)),
        capChannel(mix(rgb[1] * m + detail, capChannel(c[1]) * m, w)),
        capChannel(mix(rgb[2] * m + detail, capChannel(c[2]) * m, w)),
      ];
    };
    const rockSurface = surfaceFor(snowBase, true);
    const snowSurface = surfaceFor(darkBase, false);
    for (const t of tris) {
      faces.push({
        pts: t.pts,
        colour: t.colour,
        normals: t.pts.map((v) => normalize(acc.get(v))),
        depthTest: true,
        surface: t.colour === darkBase ? rockSurface : snowSurface,
      });
    }
  }
  return faces;
}

// The valley lighting, used to light a ridge's snow from inside face.surface.
// Built once, like valleyShade.
let cachedRidgeLit = null;
function ridgeLitShade() {
  if (!cachedRidgeLit) cachedRidgeLit = makeShade(VALLEY_ENV);
  return cachedRidgeLit;
}

function scaled(c, k) {
  return [c[0] * k, c[1] * k, c[2] * k];
}

function mixCol(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

// The continuous far snowbank the trees are rooted on: one unbroken mound of
// snow spanning z=50..120 across the valley floor, top facing up so the moon
// lights it, plus a low front lip facing the camera so the bank reads solid.
function bankFaces() {
  const faces = [];
  const topAt = (x, z) => 1.1 + 1.3 * vnoise(x * 0.05, z * 0.05);
  const z0 = 50;
  const z1 = 120;
  const x0 = -120;
  const x1 = 460;
  const sx = 20;
  const sz = (z1 - z0) / 3;
  for (let x = x0; x < x1; x += sx) {
    for (let k = 0; k < 3; k++) {
      const za = z0 + k * sz;
      const zb = za + sz;
      const xa = x;
      const xb = Math.min(x + sx, x1);
      // Up-facing snow top.
      faces.push({
        pts: [
          [xa, topAt(xa, za), za],
          [xa, topAt(xa, zb), zb],
          [xb, topAt(xb, zb), zb],
          [xb, topAt(xb, za), za],
        ],
        colour: BANK_SNOW,
      });
    }
    // Front lip at z0 facing -Z.
    const ta = topAt(x, z0);
    const tb = topAt(Math.min(x + sx, x1), z0);
    faces.push({
      pts: [
        [Math.min(x + sx, x1), 0, z0],
        [x, 0, z0],
        [x, ta, z0],
        [Math.min(x + sx, x1), tb, z0],
      ],
      colour: BANK_SNOW,
    });
  }
  return faces;
}

// Grouped evergreen clusters of varied heights, at least 80 trees, kept clear
// of the approach corridor (x>0, z<0) and rooted on the far snowbank. Each tree
// is three overlapping tiers of crossed triangles (one facing -Z, one facing
// +X) so it reads from any angle and never goes edge-on.
function coniferFaces() {
  const faces = [];
  const clusters = [
    [-60, 70], [10, 85], [90, 65], [170, 90], [250, 70], [330, 95], [-20, 105], [140, 110],
  ];
  const bankTop = (x, z) => 1.1 + 1.3 * vnoise(x * 0.05, z * 0.05);
  for (let c = 0; c < clusters.length; c++) {
    const [cx, cz] = clusters[c];
    for (let m = 0; m < 12; m++) {
      const g = c * 100 + m;
      const h1 = hash2(g, 101);
      const h2 = hash2(g, 202);
      const h3 = hash2(g, 303);
      const x = cx + (h1 - 0.5) * 60;
      const z = cz + (h2 - 0.5) * 40;
      if (x > 0 && z < 0) continue; // keep the approach corridor clear
      const zc = clamp(z, 52, 118);
      const base = bankTop(x, zc);
      const hgt = 7 + 9 * h3;
      const w = 0.2 * hgt; // half-width
      const tiers = [
        [0.0, 0.55, w],
        [0.35, 0.8, w * 0.75],
        [0.6, 1.0, w * 0.5],
      ];
      for (const [f0, f1, tw] of tiers) {
        const y0 = base + f0 * hgt;
        const y1 = base + f1 * hgt;
        // Triangle facing -Z (towards the opening camera).
        faces.push({
          pts: [[x + tw, y0, zc], [x - tw, y0, zc], [x, y1, zc]],
          colour: CONIFER,
        });
        // Triangle facing +X (crossed, so it never goes edge-on).
        faces.push({
          pts: [[x, y0, zc + tw], [x, y0, zc - tw], [x, y1, zc]],
          colour: CONIFER,
        });
      }
    }
  }
  return faces;
}

let cachedFaces = null;
export function valleyFaces() {
  if (!cachedFaces) {
    cachedFaces = [].concat(
      cliffFaces(),
      cliffReturn(),
      outcropFaces(),
      ridgeFaces(),
      bankFaces(),
      coniferFaces(),
    );
  }
  return cachedFaces;
}