// The night sky: an elevation gradient, a moon, and a stable star field.
// No Node imports; browser-safe. No Math.random: every "random" value is a
// hash of position, so a frame always renders the same bytes and stars never
// crawl between frames.

import { clamp, smoothstep, degToRad } from './mathutil.js';
import { gradient, hash2 } from './color.js';
import { normalize } from './vec3.js';
import { horizonY } from './camera.js';

// A normalized world vector for a high moon a little behind the camera's
// start: high (+y), behind the opening shot (-z). This is the LIGHT source:
// the cold key that shades the snow and ice. The opening camera looks away
// from it, so it is never seen directly.
export const MOON_DIR = normalize([-0.30, 0.86, -0.41]);

// The one VISIBLE lunar disc, art-directed along this normalized direction so
// it sits upper right in the opening. It is fixed in world space (a direction,
// not a position), so it hangs still as the drone moves and there is never a
// second disc: the sky pass draws the disc here and nowhere else.
export const VISIBLE_MOON_DIR = normalize([0.05, 0.22, 1]);

// The film's framing, for sizing the disc: 720p with a 55-degree vertical
// field of view. The moon's angular sizes are set so the crisp core reads ~18 px
// and the soft halo ~100 px at this framing; being angles, they scale with the
// frame like a real object at any other size.
const REF_FOCAL = 360 / Math.tan(degToRad(55) / 2);
const MOON_CORE_ANG = 18 / REF_FOCAL; // crisp cool-white core radius
const MOON_HALO_ANG = 100 / REF_FOCAL; // soft blue halo reach
const MOON_EDGE_ANG = 1.5 / REF_FOCAL; // a ~1.5 px crisp edge
const MOON_HALO_COS = Math.cos(MOON_HALO_ANG); // cheap reject before acos

// Night gradient by elevation: 0 (horizon) to 1 (straight up). The horizon is
// always lighter than the top.
const SKY_STOPS = [
  [0.0, [18, 26, 46]], // horizon
  [1.0, [4, 7, 16]], // overhead
];

export function skyColor(elevation) {
  return gradient(SKY_STOPS, clamp(elevation, 0, 1));
}

// The moon's light as a number 0..~1.3, to be multiplied by a cold white
// glow colour. gdot is the cosine of the angle between a ray and MOON_DIR: a
// small bright disc plus a wide soft halo. Zero when gdot <= 0.
export function moonGlow(gdot) {
  if (gdot <= 0) return 0;
  return Math.pow(gdot, 2200) + 0.3 * Math.pow(gdot, 40);
}

// --- stars ---
// A stable field of world-locked stars. The sky is quantised into cells of
// about STAR_CELL radians; each cell's hash decides whether it holds a star
// and how bright it is. Because the field is a function of the WORLD
// direction, not of the pixel, the stars hang still in the sky as the camera
// moves and never crawl between frames.

const STAR_CELL = 100; // cells of about 0.57 degrees
const STAR_KEEP = 0.9965; // fraction of cells that hold a star

// 0..1 for the screen pixel (x, y) seen through camera `cam`.
export function stars(x, y, cam) {
  const [fx, fy, fz] = cam.forward;
  const [rx, ry, rz] = cam.right;
  const [ux, uy, uz] = cam.up;
  const sx = x - cam.width / 2;
  const vUp = cam.height / 2 - y;
  const dx = fx * cam.focal + rx * sx + ux * vUp;
  const dy = fy * cam.focal + ry * sx + uy * vUp;
  const dz = fz * cam.focal + rz * sx + uz * vUp;
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const nx = dx / len;
  const ny = dy / len;
  const nz = dz / len;

  const kx = Math.floor(nx * STAR_CELL);
  const ky = Math.floor(ny * STAR_CELL);
  const kz = Math.floor(nz * STAR_CELL);
  const h = hash2(kx, ky * 512 + kz);
  if (h < STAR_KEEP) return 0;

  // A soft round star: fade from the cell centre outwards, so a star reads
  // as a dot rather than a square of the cell.
  const ax = kx + 0.5;
  const ay = ky + 0.5;
  const az = kz + 0.5;
  const cl = Math.sqrt(ax * ax + ay * ay + az * az);
  const along = (nx * ax + ny * ay + nz * az) / cl;
  const perp = Math.sqrt(Math.max(0, 1 - along * along)) * STAR_CELL;
  const fade = 1 - perp / 0.45;
  if (fade <= 0) return 0;

  return ((h - STAR_KEEP) / (1 - STAR_KEEP)) * Math.min(1, fade);
}

// --- the sky pass ---

// Elevation -> colour table, built once at module load (the sky does not
// change over the film), so the inner loop is plain number lookups.
const LUT_N = 512;
const lutR = new Float64Array(LUT_N);
const lutG = new Float64Array(LUT_N);
const lutB = new Float64Array(LUT_N);
for (let i = 0; i < LUT_N; i++) {
  const c = skyColor(i / (LUT_N - 1));
  lutR[i] = c[0];
  lutG[i] = c[1];
  lutB[i] = c[2];
}

// Fills every pixel above horizonY(cam) with the gradient, the stars and the
// visible moon, in one pass over the rows. No per-pixel allocation; plain
// numbers in the inner loop. A light dither keeps the gradient from banding.
export function drawSky(buf, cam) {
  const { width, height, data } = buf;
  const horizon = horizonY(cam);
  const skyBottom = Math.min(height, Math.max(0, Math.ceil(horizon)));
  if (skyBottom <= 0) return;

  const [fx, fy, fz] = cam.forward;
  const [rx, ry, rz] = cam.right;
  const [ux, uy, uz] = cam.up;
  const [vx, vy, vz] = VISIBLE_MOON_DIR;
  const w2 = width / 2;
  const h2 = height / 2;
  const focal = cam.focal;

  for (let y = 0; y < skyBottom; y++) {
    const vUp = h2 - y;
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      const sx = x - w2;
      // Ray direction in plain numbers (same maths as screenRay).
      const dx = fx * focal + rx * sx + ux * vUp;
      const dy = fy * focal + ry * sx + uy * vUp;
      const dz = fz * focal + rz * sx + uz * vUp;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const elev = dy / len;

      // Most of the colour change sits near the horizon, like a real sky.
      const t = Math.pow(clamp(elev, 0, 1), 0.7);
      const li = (t * (LUT_N - 1)) | 0;
      let r = lutR[li];
      let g = lutG[li];
      let b = lutB[li];

      // The one visible moon: a crisp cool-white disc with a soft blue halo,
      // along VISIBLE_MOON_DIR. The lighting moon (MOON_DIR) is a different,
      // high direction the opening camera cannot see, so there is no second
      // disc. A cheap cosine reject keeps the acos off almost every pixel.
      const gdot = (dx * vx + dy * vy + dz * vz) / len;
      if (gdot > MOON_HALO_COS) {
        const ang = Math.acos(gdot);
        if (ang < MOON_HALO_ANG) {
          const hf = 1 - ang / MOON_HALO_ANG;
          const ha = hf * hf;
          r += 34 * ha;
          g += 62 * ha;
          b += 122 * ha;
          if (ang < MOON_CORE_ANG) {
            const core = clamp((MOON_CORE_ANG - ang) / MOON_EDGE_ANG + 1, 0, 1);
            r += (243 - r) * core;
            g += (249 - g) * core;
            b += (255 - b) * core;
          }
        }
      }

      // Stars, fading out towards the horizon so they do not crowd it.
      const s = stars(x, y, cam);
      if (s > 0) {
        const amt = s * smoothstep(0, 0.12, elev);
        if (amt > 0) {
          r += 205 * amt;
          g += 214 * amt;
          b += 238 * amt;
        }
      }

      // Dither before writing, so the gradient has no visible bands.
      const dither = hash2(x, y) - 0.5;
      const i = row + x * 4;
      data[i] = r + dither;
      data[i + 1] = g + dither;
      data[i + 2] = b + dither;
      data[i + 3] = 255;
    }
  }
}