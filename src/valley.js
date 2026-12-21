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
// Outcrop materials: a thin blue snow crust on top, dark tapered rock under.
export const LEDGE_SNOW = [168, 190, 214]; // the crust, aimed to read ~[112,146,185]
export const LEDGE_ROCK = [42, 52, 70]; // the tapered underside and front rim
const CREVICE = [14, 20, 32]; // vertical cracks cut into the dark cliff
const SEAM = [118, 138, 166]; // fine irregular snow seams in the cliff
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
// return wall at z=-55 extending 350 m towards -X, whose summit is a snowy
// sloped band. The silhouette is broken with stepped tapered rock spurs and a
// sloping snowy talus at its base, and its foot is grounded in a snowbank with
// clustered firs and a varied ice edge. Wound so its normals point -Z, towards
// the opening camera.
function cliffReturn() {
  const faces = [];
  const zEnd = -55;
  const x0 = 0;
  const x1 = -350;
  const dx = 12;
  const summit = cliffSummit(zEnd);
  const topAt = (x) => {
    // Sloped summit: full height at the cliff face, falling towards -X, with
    // noise so it is irregular rather than a straight ramp.
    const fall = smoothstep(x1, -20, x);
    return Math.max(2, summit * (0.25 + 0.75 * fall) * (0.85 + 0.3 * vnoise(x * 0.04, 6.1)));
  };
  for (let x = x1; x < x0; x += dx) {
    const xa = x;
    const xb = Math.min(x + dx, x0);
    const ta = topAt(xa);
    const tb = topAt(xb);
    const snowA = Math.min(ta, ta * 0.7 + 3);
    const snowB = Math.min(tb, tb * 0.7 + 3);
    // Rock body up to the snow line, in shadowed slate so the return reads as
    // a closing wall rather than a lit slab.
    faces.push({
      pts: [[xb, 0, zEnd], [xa, 0, zEnd], [xa, snowA, zEnd], [xb, snowB, zEnd]],
      colour: RETURN_ROCK,
    });
    // Snowy sloped summit band on top.
    faces.push({
      pts: [[xb, snowB, zEnd], [xa, snowA, zEnd], [xa, ta, zEnd], [xb, tb, zEnd]],
      colour: SNOW,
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
  addReturnSpurs(faces, zEnd, topAt);
  addCornerButtresses(faces, zEnd);
  addFootBank(faces, zEnd);
  return faces;
}

// A continuous irregular fan of large shaded rock buttresses wrapping the
// vertical corner where the closing return meets the cliff at (0, 0, zEnd).
// The fan runs from z=-85 to z=-12 with its feet spread over x=-50..+18 and
// receding to x<=0 at summits staggered 10..76 m; every sloping face carries a
// broken diagonal snow cap. It covers the vertical join, ties into the foot
// bank, and stays clear of the portal: the feet nearest the portal are kept
// low so the tunnel sightline is never cut. Wound so the outward faces point
// towards the opening camera.
function addCornerButtresses(faces, zEnd) {
  const zA = -85;
  const zB = -12;
  const count = 13;
  for (let k = 0; k < count; k++) {
    const u = k / (count - 1);
    const zc = zA + (zB - zA) * u + (vnoise(k * 2.9, 211) - 0.5) * 6;
    const zw = 8 + 8 * hash2(k, 213);
    const za = Math.max(zc - zw / 2, zA);
    const zb = Math.min(zc + zw / 2, zB);
    // Foot spread over x=-50..+18, staggered so the fan's feet cover the range.
    const xOut = -50 + 68 * hash2(k, 217);
    // Summit recedes to x<=0, staggered.
    const xSum = -1 - 6 * hash2(k, 221);
    // Height staggered 10..76 m; the feet nearest the portal are kept low so
    // the tunnel sightline stays clear.
    const hRaw = 10 + 66 * hash2(k, 219);
    const portalFade = smoothstep(-34, -12, zc);
    const h = Math.max(10, hRaw * (1 - 0.6 * portalFade));
    // Outward sloped face, wound so the normal points towards the camera.
    faces.push({
      pts: [
        [xOut, 0, za],
        [xSum, h, za],
        [xSum, h, zb],
        [xOut, 0, zb],
      ],
      colour: RETURN_ROCK,
    });
    // Broken diagonal snow cap on the sloping face, a touch proud of it so the
    // diagonal edge reads; the two ends drop by different amounts.
    const capOff = 0.14;
    const capDrop = 2 + 4 * hash2(k, 223);
    const f1 = 0.7 + 0.6 * hash2(k, 225);
    const f2 = 0.7 + 0.6 * hash2(k, 227);
    const d1 = Math.min(capDrop * f1, h);
    const d2 = Math.min(capDrop * f2, h);
    const xb1 = xSum + (xOut - xSum) * (d1 / h);
    const xb2 = xSum + (xOut - xSum) * (d2 / h);
    faces.push({
      pts: [
        [xSum + capOff, h, za],
        [xSum + capOff, h, zb],
        [xb2 + capOff, h - d2, zb],
        [xb1 + capOff, h - d1, za],
      ],
      colour: SNOW,
    });
  }
}

// Stepped tapered rock spurs that break the return's straight silhouette near
// the corner. Each is two stacked triangles (wound -Z like the wall) rising in
// steps above the summit, so the skyline is not a clean box edge.
function addReturnSpurs(faces, zEnd, topAt) {
  for (let k = 0; k < 6; k++) {
    const x = -8 - k * 26 - 9 * hash2(k, 111);
    const t = topAt(x);
    const h = 5 + 9 * hash2(k, 113);
    const w = 4 + 6 * hash2(k, 117);
    // Lower step (wound -Z: right-to-left base so the normal points -Z).
    faces.push({
      pts: [[x + w, t, zEnd], [x - w, t, zEnd], [x, t + h, zEnd]],
      colour: RETURN_ROCK,
    });
    // Upper step, narrower and higher, so the spur is stepped and tapered.
    faces.push({
      pts: [[x + w * 0.55, t + h * 0.45, zEnd], [x - w * 0.55, t + h * 0.45, zEnd],
            [x, t + h * 1.35, zEnd]],
      colour: RETURN_ROCK,
    });
  }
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
export function cornerButtressFaces(zEnd = -55) {
  const faces = [];
  addCornerButtresses(faces, zEnd);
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

// Two or more receding layers of continuous jagged snow ridgelines, toned so
// they read as clearly separated dark / mid / pale bands with stronger
// atmospheric haze instead of washed-out flat white. Each layer is one
// ridgeline sampled every ~12 m across x=-900..850, with several shaded ridged
// facets through the snow and heights varied across the width. Kept below the
// visible moon's elevation so they never cover it at t=0.
function ridgeFaces() {
  const faces = [];
  const layers = [
    { z: 190, hMin: 40, hMax: 115, seed: 11, snowK: 0.62, darkK: 0.6, pale: 0.0 },
    { z: 400, hMin: 65, hMax: 165, seed: 22, snowK: 0.8, darkK: 0.8, pale: 0.35 },
    { z: 620, hMin: 115, hMax: 205, seed: 33, snowK: 0.95, darkK: 0.95, pale: 0.7 },
  ];
  for (const L of layers) {
    const step = 12;
    // Column x: a 12 m grid jittered by up to 8 m with smooth noise, kept at
    // least 2 m apart so no column folds past its neighbour. The jitter breaks
    // the regular vertical rectangles of a plain grid.
    const xs = [];
    for (let x = -900; x <= 850; x += step) {
      const jitter = (vnoise(x * 0.05, L.seed + 7) - 0.5) * 16;
      const prev = xs.length ? xs[xs.length - 1] : -Infinity;
      xs.push(Math.max(x + jitter, prev + 2));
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
    // dark facets are scaled so the near layer reads darkest.
    const snowBase = mixCol(scaled(RIDGE_SNOW, L.snowK), RIDGE_PALE, L.pale);
    const darkBase = scaled(RIDGE_DARK, L.darkK);
    // Each neighbouring pair is joined by four triangles, wound so every
    // normal points up and towards the camera: two dark under the snowline,
    // two snowy above. Several shaded ridged facets run through the snow.
    for (let i = 0; i < cols.length - 1; i++) {
      const A = cols[i];
      const B = cols[i + 1];
      const v = hash2(i * 13, L.seed + 3);
      const dark = scaled(darkBase, 0.8 + 0.4 * v);
      const snow = scaled(snowBase, 0.86 + 0.28 * hash2(i * 13 + 1, L.seed + 3));
      const facet = scaled(snowBase, 0.7 + 0.2 * hash2(i * 13 + 2, L.seed + 5));
      faces.push(
        { pts: [A.foot, A.snow, B.snow], colour: dark },
        { pts: [A.foot, B.snow, B.foot], colour: dark },
        { pts: [A.snow, A.crest, B.snow], colour: snow },
        { pts: [A.crest, B.crest, B.snow], colour: facet },
      );
    }
  }
  return faces;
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