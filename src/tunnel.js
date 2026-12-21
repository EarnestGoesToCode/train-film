// The tunnel portal at the head of the bridge, the glow that builds inside it
// as the engine approaches, and the headlamp beam it throws once the engine is
// out. The portal is a static mesh built once and cached; the glow and the beam
// are per-pixel passes bound to their own screen area. No Node imports;
// browser-safe. No Math.random.

import { clamp, smoothstep, mix, degToRad } from './mathutil.js';
import { hash2 } from './color.js';
import { box, faceNormal } from './mesh.js';
import { makeShade } from './lighting.js';
import { MOON_DIR } from './sky.js';
import { noseX } from './timeline.js';
import { project } from './camera.js';
import { dot, sub, normalize, scale, add, cross, length } from './vec3.js';

// --- the one set of numbers ---
export const TUNNEL = Object.freeze({
  faceX: 0.2, // the portal's front plane, a touch proud of the cliff at x=0
  sill: 31.5, // the opening's bottom
  spring: 36.0, // where the arch starts
  apex: 39.5, // the opening's top
  innerR: 3.5, // half the 7 m inner width
  ringR: 5.1, // outer radius of the voussoir ring (a thick outer arch)
  bandR: 6.2, // outer radius of the snowy cap band
  surround: 7.0, // half the ~14 m surround across
  voussoirs: 18,
  beamLen: 34, // the headlamp cone's length, metres
  lampY: 33.9, // the locomotive lamp's height
});

const { faceX, sill, spring, apex, innerR, ringR, bandR, surround, voussoirs } = TUNNEL;

// --- palette ---
const STONE = [74, 82, 100]; // chunky cold stone, a step darker than the cliff
const STONE_DARK = [56, 62, 78]; // the shadowed joints and the inner ring
const SOOT = [7, 8, 11]; // the black opening
const SNOW = [214, 226, 242]; // the cap and the buttress tops
const GLOW = [150, 190, 235]; // the restrained blue-white glow
const LAMP = [235, 242, 252]; // the headlamp's own white

// --- the shade ---
// The portal is stone lit by the same cold moon as the bridge, but the sooty
// opening gives its colour straight (it is a hole, not a lit surface).
const TUNNEL_ENV = Object.freeze({
  sunDir: MOON_DIR,
  sunColour: [150, 170, 210],
  sunStrength: 1.0,
  skyTop: [42, 54, 82],
  seaBounce: [12, 16, 26],
  haze: [18, 26, 46],
  hazeDensity: 0.001,
  lights: {},
  points: [],
});
let shadeCache = null;
export function tunnelShade() {
  if (!shadeCache) {
    const moon = makeShade(TUNNEL_ENV);
    shadeCache = (face, normal, centre, depth) =>
      face.night ? face.colour : moon(face, normal, centre, depth);
  }
  return shadeCache;
}

// A flat face at the portal plane, wound so its normal points +X (towards the
// approaching camera). `pts` are [y, z] pairs; x is fixed at faceX (or `x`).
function flat(pts, colour, x = faceX, night = false) {
  const faces = pts.map(([y, z]) => [x, y, z]);
  const n = faceNormal({ pts: faces });
  if (n[0] < 0) faces.reverse();
  const face = { pts: faces, colour };
  if (night) face.night = true;
  return face;
}

// A point on the arch at angle a (0 at the +Z springing, pi at the -Z one),
// radius r: [y, z].
function archPt(a, r) {
  return [spring + r * Math.sin(a), r * Math.cos(a)];
}

// --- the cached mesh ---
// The sooty opening, the radial voussoir ring, the thick outer band, the snowy
// cap, the flanking piers and the buttresses. Built once.
let cache = null;
export function tunnelFaces() {
  if (cache) return cache;
  const faces = [];

  // The sooty black opening: up the left jamb, over the arch, down the right
  // jamb, closed along the sill. Wound for a +X normal by `flat`.
  const open = [[sill, -innerR], [spring, -innerR]];
  const NA = 20;
  for (let i = 0; i <= NA; i++) {
    const a = Math.PI - (Math.PI * i) / NA; // pi -> 0, left to right
    open.push(archPt(a, innerR));
  }
  open.push([spring, innerR], [sill, innerR]);
  faces.push(flat(open, SOOT, faceX, true));

  // The voussoir ring: `voussoirs` radial stones from the inner radius to the
  // ring radius, each with a subtle per-stone shade so the arch reads chunky.
  const n = voussoirs;
  for (let i = 0; i < n; i++) {
    const a0 = (Math.PI * i) / n;
    const a1 = (Math.PI * (i + 1)) / n;
    const jitter = 0.9 + 0.2 * hash2(i, 7);
    const col = [
      STONE[0] * jitter,
      STONE[1] * jitter,
      STONE[2] * jitter,
    ];
    faces.push(
      flat(
        [
          archPt(a0, innerR),
          archPt(a1, innerR),
          archPt(a1, ringR),
          archPt(a0, ringR),
        ],
        col,
        faceX + 0.1,
      ),
    );
  }

  // The thick outer band and its snowy cap, over the upper half of the arch.
  const NB = 24;
  for (let i = 0; i < NB; i++) {
    const a0 = (Math.PI * i) / NB;
    const a1 = (Math.PI * (i + 1)) / NB;
    const mid = (a0 + a1) / 2;
    const snowy = mid > 0.5 && mid < Math.PI - 0.5; // the crown gets the cap
    faces.push(
      flat(
        [
          archPt(a0, ringR),
          archPt(a1, ringR),
          archPt(a1, bandR),
          archPt(a0, bandR),
        ],
        snowy ? SNOW : STONE_DARK,
        faceX + 0.05,
      ),
    );
  }

  // The flanking piers: solid stone from the sill to the spring, outboard of
  // the opening, closing the surround to +-surround.
  for (const s of [-1, 1]) {
    const zi = s * innerR;
    const zo = s * surround;
    faces.push(
      flat(
        [
          [sill, zi],
          [spring, zi],
          [spring, zo],
          [sill, zo],
        ],
        STONE,
        faceX,
      ),
    );
  }

  // The buttresses: chunky piers standing proud of the facade either side.
  for (const s of [-1, 1]) {
    const zc = s * (surround - 0.9);
    faces.push(
      ...box(
        [faceX, sill - 0.6, zc - 1.1],
        [faceX + 1.3, spring + 1.6, zc + 1.1],
        STONE,
      ),
    );
    // A snowy cap on each buttress.
    faces.push(
      ...box(
        [faceX - 0.1, spring + 1.6, zc - 1.25],
        [faceX + 1.45, spring + 1.95, zc + 1.25],
        SNOW,
      ),
    );
  }

  cache = faces;
  return cache;
}

// --- the approach glow ---
// A scalar 0..1: zero at 0 s, growing to luminous at 6 s, then fading away as
// the engine departs so the portal does not stay lit behind it. Smooth at both
// ends, so there is no pop at 6 s.
export function portalGlow(t) {
  const rise = smoothstep(0, 6, t);
  const fall = 1 - smoothstep(6, 8.5, t);
  return rise * fall;
}

// Adds `amt` (0..1) of a blue-white glow to one layer pixel, over whatever is
// there already (the scene) or over the empty layer.
function addGlow(data, i, amt, colour) {
  if (amt <= 0) return;
  const a = amt > 1 ? 1 : amt;
  data[i] += colour[0] * a;
  data[i + 1] += colour[1] * a;
  data[i + 2] += colour[2] * a;
}

// The glow inside the arch, its halo, the snowy lip and the widening pool on
// the rails. A per-pixel pass bound to the portal's screen area. `cam` is the
// camera of the buffer being drawn (the 2x layer camera).
export function drawTunnelGlow(dst, cam, t) {
  const g = portalGlow(t);
  if (g <= 0) return;
  const { width, height, data } = dst;

  // Screen bounds of the opening plus a halo margin, from projected corners.
  const margin = 2.2;
  const corners = [
    [faceX, sill - margin, -innerR - margin],
    [faceX, sill - margin, innerR + margin],
    [faceX, apex + margin, -innerR - margin],
    [faceX, apex + margin, innerR + margin],
  ];
  let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
  let any = false;
  for (const p of corners) {
    const q = project(cam, p);
    if (!q) continue;
    any = true;
    bx0 = Math.min(bx0, q.x); bx1 = Math.max(bx1, q.x);
    by0 = Math.min(by0, q.y); by1 = Math.max(by1, q.y);
  }
  if (!any) return;
  const xA = Math.max(0, Math.floor(bx0));
  const xB = Math.min(width - 1, Math.ceil(bx1));
  const yA = Math.max(0, Math.floor(by0));
  const yB = Math.min(height - 1, Math.ceil(by1));
  if (xA > xB || yA > yB) return;

  const [fx, fy, fz] = cam.forward;
  const [rx, ry, rz] = cam.right;
  const [ux, uy, uz] = cam.up;
  const focal = cam.focal;
  const w2 = width / 2;
  const h2 = height / 2;
  const [px, py, pz] = cam.pos;
  // The pool on the rails widens as the glow grows.
  const poolR = mix(1.2, 5.5, g);

  for (let sy = yA; sy <= yB; sy++) {
    const vUp = h2 - sy;
    const row = sy * width * 4;
    for (let sx = xA; sx <= xB; sx++) {
      const hdx = sx - w2;
      const dx = fx * focal + rx * hdx + ux * vUp;
      const dy = fy * focal + ry * hdx + uy * vUp;
      const dz = fz * focal + rz * hdx + uz * vUp;
      const i = row + sx * 4;

      // 1. The glow inside the arch: where the ray meets the portal plane
      //    inside the opening, light it, brightest low and centred.
      if (Math.abs(dx) > 1e-9) {
        const u = (faceX - px) / dx;
        if (u > 0) {
          const hy = py + u * dy;
          const hz = pz + u * dz;
          const az = Math.abs(hz);
          const zMax =
            hy <= spring
              ? innerR
              : Math.sqrt(Math.max(0, innerR * innerR - (hy - spring) * (hy - spring)));
          if (hy >= sill && hy <= apex && az < zMax) {
            // Brighter towards the sill (the lip) and the centre.
            const low = 1 - clamp((hy - sill) / (apex - sill), 0, 1);
            const cent = 1 - clamp(az / innerR, 0, 1);
            const amt = g * (0.27 + 0.33 * low + 0.2 * cent);
            addGlow(data, i, amt, GLOW);
          }
        }
      }

      // 2. The pool on the rails: where the ray meets the deck plane just in
      //    front of the portal, within a widening ellipse.
      if (Math.abs(dy) > 1e-9) {
        const v = (31.7 - py) / dy;
        if (v > 0) {
          const wx = px + v * dx;
          const wz = pz + v * dz;
          if (wx > faceX && wx < faceX + poolR + 2) {
            const ex = (wx - faceX - 0.5) / (poolR + 1.5);
            const ez = wz / (poolR * 0.6 + 0.4);
            const d2 = ex * ex + ez * ez;
            if (d2 < 1) {
              const fall = 1 - d2;
              addGlow(data, i, g * 0.5 * fall * fall, GLOW);
            }
          }
        }
      }
    }
  }

  // 3. The snowy lip and the halo: a soft screen-space glow around the opening.
  //    Cheaper than a world pass and reads as light blooming off the lip.
  const lc = project(cam, [faceX, sill + 0.4, 0]);
  const uc = project(cam, [faceX, (sill + apex) / 2, 0]);
  if (lc && uc) {
    const rad = Math.max(6, Math.abs(uc.y - lc.y) * 1.15);
    const x0 = Math.max(0, Math.floor(uc.x - rad));
    const x1 = Math.min(width - 1, Math.ceil(uc.x + rad));
    const y0 = Math.max(0, Math.floor(lc.y - rad * 0.5));
    const y1 = Math.min(height - 1, Math.ceil(lc.y + rad * 0.6));
    for (let sy = y0; sy <= y1; sy++) {
      const row = sy * width * 4;
      for (let sx = x0; sx <= x1; sx++) {
        const ddx = (sx - uc.x) / rad;
        const ddy = (sy - lc.y) / (rad * 0.7);
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 >= 1) continue;
        const fall = 1 - d2;
        addGlow(data, row + sx * 4, g * 0.3 * fall * fall, GLOW);
      }
    }
  }
}

// --- the headlamp beam ---
// The beam is tilted a little down so it rakes the deck ahead of the engine.
const BEAM_TILT = 0.075;
const BEAM_R0 = 0.3; // the cone's radius at the lamp

// The facing is dominated by the beam's own axis towards the camera (head-on
// ~1, side-on ~0), with a smaller camera-gaze term so a lens aimed at the lamp
// still reads a little faced. The gaze alone would keep a beam pointed away
// from the lens at full width and brightness; the axis term is what ties the
// beam to the physical world.
const FACING_AXIAL = 0.7;
const FACING_GAZE = 0.3;

// The corrected facing, shared by the intensity function and the draw pass so
// the two can never disagree: the dot of the +X beam direction with the
// normalized lamp-to-camera vector, plus a smaller camera-gaze component.
export function beamFacing(cam, beam) {
  const toCam = normalize(sub(cam.pos, beam.lamp));
  const axial = clamp(dot(beam.dir, toCam), 0, 1);
  const toLamp = normalize(sub(beam.lamp, cam.pos));
  const gaze = clamp(dot(toLamp, cam.forward), 0, 1);
  return clamp(FACING_AXIAL * axial + FACING_GAZE * gaze, 0, 1);
}

// The beam at time t: { lamp, dir, len, ramp }, or null while the nose is still
// in the portal. dir is the unit axis, +X tilted down.
export function beamAt(t) {
  const nx = noseX(t);
  if (nx < 0) return null;
  const ramp = smoothstep(6, 6.6, t);
  if (ramp <= 0) return null;
  return {
    lamp: [nx + 0.02, TUNNEL.lampY, 0],
    dir: normalize([1, -BEAM_TILT, 0]),
    len: TUNNEL.beamLen,
    ramp,
  };
}

// The beam's brightness at a point `s` along its axis and a perpendicular
// distance `d` from it. The cone is wider and brighter the more the camera
// faces the lamp. `facing` is precomputed by the caller. Shared by the draw
// pass and the tests so the two can never disagree.
function beamIntensityAt(beam, facing, s, d) {
  const half = degToRad(8) * (0.7 + 0.6 * facing);
  const r = BEAM_R0 + s * Math.tan(half);
  // A soft bell across the cone: densest on the axis, easing to nothing well
  // inside the bounds, so there is no hard radial edge to crop.
  const radial = Math.exp(-(d * d) / (r * r));
  // Along the axis: bright mist at the lamp, about 35% of it at the halfway
  // mark, easing to nothing at the far end. Smooth at both ends, so the beam
  // never reads as a hard-edged wedge.
  const u = s / beam.len;
  const taper = (1 - u) * (1 - u) * (1 + 0.8 * u);
  const bright = beam.ramp * (0.5 + 0.5 * facing);
  return bright * radial * taper;
}

// The beam's brightness at a world point, for the tests.
export function beamIntensity(cam, t, p) {
  const beam = beamAt(t);
  if (!beam) return 0;
  const a = sub(p, beam.lamp);
  const s = dot(a, beam.dir);
  if (s < 0 || s > beam.len) return 0;
  const perp = sub(a, scale(beam.dir, s));
  return beamIntensityAt(beam, beamFacing(cam, beam), s, length(perp));
}

// Throws the 34 m cone of luminous air. A per-pixel pass bound to the cone's
// screen area: each pixel's ray is brought to its closest point on the beam
// axis and lit by how near and how far along it falls.
export function drawHeadlampBeam(dst, cam, t) {
  const beam = beamAt(t);
  if (!beam) return;
  const { width, height, data } = dst;
  const { lamp, dir, len } = beam;

  // Screen bounds of the cone: the lamp plus the far disc of radius rFar.
  const facing = beamFacing(cam, beam);
  const half = degToRad(8) * (0.7 + 0.6 * facing);
  const rFar = BEAM_R0 + len * Math.tan(half);
  const side = normalize(cross(dir, [0, 1, 0]));
  const up = normalize(cross(side, dir));
  const far = add(lamp, scale(dir, len));
  let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
  let any = false;
  for (const [su, sv] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const q = project(cam, add(far, add(scale(side, su * rFar), scale(up, sv * rFar))));
    if (!q) continue;
    any = true;
    bx0 = Math.min(bx0, q.x); bx1 = Math.max(bx1, q.x);
    by0 = Math.min(by0, q.y); by1 = Math.max(by1, q.y);
  }
  const ql = project(cam, lamp);
  if (ql) {
    any = true;
    bx0 = Math.min(bx0, ql.x); bx1 = Math.max(bx1, ql.x);
    by0 = Math.min(by0, ql.y); by1 = Math.max(by1, ql.y);
  }
  if (!any) return;
  const xA = Math.max(0, Math.floor(bx0));
  const xB = Math.min(width - 1, Math.ceil(bx1));
  const yA = Math.max(0, Math.floor(by0));
  const yB = Math.min(height - 1, Math.ceil(by1));
  if (xA > xB || yA > yB) return;

  const [fx, fy, fz] = cam.forward;
  const [rx, ry, rz] = cam.right;
  const [ux, uy, uz] = cam.up;
  const focal = cam.focal;
  const w2 = width / 2;
  const h2 = height / 2;
  const [px, py, pz] = cam.pos;
  const [dx0, dy0, dz0] = dir;
  // w0 = cam.pos - lamp, for the line-line closest point.
  const w0x = px - lamp[0], w0y = py - lamp[1], w0z = pz - lamp[2];
  const ed = dx0 * w0x + dy0 * w0y + dz0 * w0z; // e = dot(dir, w0)

  for (let sy = yA; sy <= yB; sy++) {
    const vUp = h2 - sy;
    const row = sy * width * 4;
    for (let sx = xA; sx <= xB; sx++) {
      const hdx = sx - w2;
      const dx = fx * focal + rx * hdx + ux * vUp;
      const dy = fy * focal + ry * hdx + uy * vUp;
      const dz = fz * focal + rz * hdx + uz * vUp;
      const vl = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (vl < 1e-9) continue;
      const vx = dx / vl, vy = dy / vl, vz = dz / vl;
      const b = vx * dx0 + vy * dy0 + vz * dz0; // dot(V, dir)
      const denom = 1 - b * b;
      if (Math.abs(denom) < 1e-6) continue; // ray parallel to the axis
      const d = vx * w0x + vy * w0y + vz * w0z; // d = dot(V, w0)
      const s = (ed - b * d) / denom; // along the axis
      if (s < 0 || s > len) continue;
      const sc = (b * ed - d) / denom; // along the ray
      if (sc < 0) continue; // the closest point is behind the lens
      // Perpendicular distance between the two closest points.
      const ax = px + vx * sc - (lamp[0] + dx0 * s);
      const ay = py + vy * sc - (lamp[1] + dy0 * s);
      const az = pz + vz * sc - (lamp[2] + dz0 * s);
      const dist = Math.sqrt(ax * ax + ay * ay + az * az);
      const amt = beamIntensityAt(beam, facing, s, dist);
      if (amt > 0) addGlow(data, row + sx * 4, amt, LAMP);
    }
  }

  // The lamp's own flare, last so it sits over the cone's root.
  drawLampFlare(dst, cam, beam);

  // Bright snowy shoulders: a soft pool where the raked beam lands on the deck
  // ahead of the engine, widening as the beam faces the camera. Kept to the
  // deck shoulders (|z| <= 2.5 m) and feathered at both ends, so it never
  // crops hard or spills off the deck.
  const poolX = lamp[0] + len * 0.55;
  const poolR = 3 + 3 * facing;
  const q0 = project(cam, [poolX - poolR, 31.7, -poolR]);
  const q1 = project(cam, [poolX + poolR, 31.7, poolR]);
  if (q0 && q1) {
    const x0 = Math.max(0, Math.floor(Math.min(q0.x, q1.x)));
    const x1 = Math.min(width - 1, Math.ceil(Math.max(q0.x, q1.x)));
    const y0 = Math.max(0, Math.floor(Math.min(q0.y, q1.y)));
    const y1 = Math.min(height - 1, Math.ceil(Math.max(q0.y, q1.y)));
    for (let sy = y0; sy <= y1; sy++) {
      const vUp = h2 - sy;
      const row = sy * width * 4;
      for (let sx = x0; sx <= x1; sx++) {
        const hdx = sx - w2;
        const dx = fx * focal + rx * hdx + ux * vUp;
        const dy = fy * focal + ry * hdx + uy * vUp;
        const dz = fz * focal + rz * hdx + uz * vUp;
        if (Math.abs(dy) < 1e-9) continue;
        const v = (31.7 - py) / dy;
        if (v <= 0) continue;
        const wx = px + v * dx;
        const wz = pz + v * dz;
        const ex = (wx - poolX) / poolR;
        const ez = wz / (poolR * 0.7);
        const d2 = ex * ex + ez * ez;
        if (d2 >= 1) continue;
        // Feather the pool across the deck shoulders: a smooth fade to nothing
        // at |z| = 2.5 m, so the pool stays on the deck and never crops.
        const zf = 1 - smoothstep(1.7, 2.5, Math.abs(wz));
        const fall = (1 - d2) * (1 - d2) * zf;
        addGlow(data, row + sx * 4, beam.ramp * 0.35 * fall, LAMP);
      }
    }
  }
}

// --- the lamp flare ---
// A soft, concentrated blue-white glow ~0.6 m across, centred precisely on the
// lamp itself. The lamp sits flush on the nose face, so any lens behind the
// nose plane is blocked by the nose: the flare fades out there instead of
// bleeding round the silhouette. Drawn inside the beam pass, before the train,
// so the near truss still paints over it.
const FLARE = [205, 228, 255];
const FLARE_R = 0.6;
const FLARE_AMT = 0.55;

function drawLampFlare(dst, cam, beam) {
  const vis = smoothstep(beam.lamp[0] - 0.6, beam.lamp[0] + 0.2, cam.pos[0]);
  if (vis <= 0) return;
  const { width, height, data } = dst;
  const q = project(cam, beam.lamp);
  if (!q) return;
  // The flare's screen radius: a little over 2 FLARE_R at the lamp's depth,
  // enough to cover the gaussian's tail without a visible edge.
  const rad = Math.max(4, FLARE_R * 2.4 * q.scale);
  const x0 = Math.max(0, Math.floor(q.x - rad));
  const x1 = Math.min(width - 1, Math.ceil(q.x + rad));
  const y0 = Math.max(0, Math.floor(q.y - rad));
  const y1 = Math.min(height - 1, Math.ceil(q.y + rad));

  const [fx, fy, fz] = cam.forward;
  const [rx, ry, rz] = cam.right;
  const [ux, uy, uz] = cam.up;
  const focal = cam.focal;
  const w2 = width / 2;
  const h2 = height / 2;
  const [px, py, pz] = cam.pos;
  const wx = beam.lamp[0] - px;
  const wy = beam.lamp[1] - py;
  const wz = beam.lamp[2] - pz;
  const w2len = wx * wx + wy * wy + wz * wz;

  for (let sy = y0; sy <= y1; sy++) {
    const vUp = h2 - sy;
    const row = sy * width * 4;
    for (let sx = x0; sx <= x1; sx++) {
      const hdx = sx - w2;
      const dx = fx * focal + rx * hdx + ux * vUp;
      const dy = fy * focal + ry * hdx + uy * vUp;
      const dz = fz * focal + rz * hdx + uz * vUp;
      const vl = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (vl < 1e-9) continue;
      // Perpendicular distance from the lamp to this pixel's ray.
      const sc = (dx * wx + dy * wy + dz * wz) / vl;
      if (sc < 0) continue;
      const perp2 = Math.max(0, w2len - sc * sc);
      const amt = FLARE_AMT * vis * Math.exp(-perp2 / (FLARE_R * FLARE_R));
      if (amt > 0.004) addGlow(data, row + sx * 4, amt, FLARE);
    }
  }
}