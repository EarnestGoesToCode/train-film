// The trestle bridge: a snow-capped steel railway carrying the line from the
// portal at x=0 to x=408 over the frozen river. Every mesh is static, built
// once and cached; a frame only draws it. The through-truss runs both sides
// from x=0 to 168 and the far side alone to 408, so the drone can look through
// the moving diagonals and still reach the window unobstructed. No Node
// imports; browser-safe. No Math.random.

import { box, faceNormal, faceCentre } from './mesh.js';
import { MOON_DIR } from './sky.js';
import { makeShade } from './lighting.js';
import { dot, sub, cross, normalize, add, scale, length } from './vec3.js';
import { hash2 } from './color.js';

// --- the one set of numbers ---
export const BRIDGE = Object.freeze({
  x0: 0,
  x1: 408,
  deckTop: 31.65, // steel deck top
  deckBot: 31.1, // deck underside; the lattice girder hangs below it
  deckHalfW: 2.4, // deck z from -2.4 to 2.4
  railZ: 0.75, // rails at z = +-0.75
  railTop: 32.0, // rail tops
  railHalfW: 0.06,
  trussZ: 2.6, // truss planes at z = +-2.6
  trussY0: 31.5, // truss bottom chord
  trussY1: 38.4, // truss top chord
  trussBothEnd: 168, // both truss sides run to here; the far side alone to x1
  bay: 12, // truss bay length
  beamW: 0.21, // beam width
  pierSpacing: 24, // piers every 24 m
  pierBaseZ: 3.4, // pier legs splay to here at y=0, tapering to trussZ
  sleeperPitch: 0.9,
});

const {
  x0, x1, deckTop, deckBot, deckHalfW, railZ, railTop, railHalfW,
  trussZ, trussY0, trussY1, trussBothEnd, bay, beamW, pierSpacing, pierBaseZ,
  sleeperPitch,
} = BRIDGE;

const SPAN = 6; // longitudinal parts come in spans of at most this length
const SLEEPER_TOP = 31.75;
const GIRDER_Y = 30.05; // girder chord under the deck
const GIRDER_TOP = 31.02; // girder diagonals reach the deck underside

// --- palette ---
// Dark navy steel; the faces that point towards the moon get the mid-blue, so
// light-facing sides read mid-blue and the rest stay dark. Snow is crisp and
// bright on the top edges; rails carry a brighter top highlight; sleepers are
// wood; footings are stone.
const STEEL = [40, 52, 76];
const STEEL_LIT = [84, 108, 148];
const SNOW = [222, 232, 246];
const RAIL = [120, 136, 160];
const RAIL_TOP = [206, 220, 242];
const WOOD = [96, 72, 50];
const STONE = [92, 100, 116];
const PLATE = [58, 74, 102];

// --- the shade ---
// A cold moon shade tuned for the bridge: a little stronger than the scene
// shade so the snow on the top edges stays crisp, hazing to the same cold blue
// as the river. Built once.
const BRIDGE_ENV = Object.freeze({
  sunDir: MOON_DIR,
  sunColour: [150, 170, 210],
  sunStrength: 1.05,
  skyTop: [44, 56, 84],
  seaBounce: [14, 20, 34],
  haze: [20, 30, 54],
  hazeDensity: 0.0011,
  lights: {},
  points: [],
});
let cachedShade = null;
export function bridgeShade() {
  if (!cachedShade) cachedShade = makeShade(BRIDGE_ENV);
  return cachedShade;
}

// --- builders ---

// An oriented box beam from p0 to p1. `w` is along u and `h` along v, where u
// and v are perpendicular to the beam axis and to `ref`. Each face takes the
// lit colour when it points towards the moon and the dark one otherwise, so
// light-facing sides read mid-blue without per-beam bookkeeping. The end caps
// are left open: every beam end is either hidden by a joint or never seen.
function beam(p0, p1, w, h, ref) {
  const d = normalize(sub(p1, p0));
  let u = cross(d, ref);
  if (length(u) < 1e-9) u = cross(d, [0, 1, 0]);
  u = normalize(u);
  const v = normalize(cross(u, d));
  const hu = w / 2;
  const hv = h / 2;
  const ring = (p) => {
    const out = [];
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      out.push([
        p[0] + u[0] * hu * su + v[0] * hv * sv,
        p[1] + u[1] * hu * su + v[1] * hv * sv,
        p[2] + u[2] * hu * su + v[2] * hv * sv,
      ]);
    }
    return out;
  };
  const a = ring(p0);
  const b = ring(p1);
  const mid = scale(add(p0, p1), 0.5);
  const faces = [];
  const quad = (pts) => {
    const n = faceNormal({ pts });
    const c = faceCentre({ pts });
    if (dot(n, sub(c, mid)) < 0) pts = pts.slice().reverse();
    faces.push({ pts, colour: dot(n, MOON_DIR) > 0.05 ? STEEL_LIT : STEEL });
  };
  quad([a[0], a[3], b[3], b[0]]);
  quad([a[1], a[2], b[2], b[1]]);
  quad([a[0], a[1], b[1], b[0]]);
  quad([a[3], a[2], b[2], b[3]]);
  return faces;
}

// A horizontal quad at height y spanning xa..xb in x and za..zb in z, wound
// upwards.
function topQuad(xa, xb, y, za, zb, colour) {
  return {
    pts: [[xa, y, za], [xa, y, zb], [xb, y, zb], [xb, y, za]],
    colour,
  };
}

// A vertical quad at fixed z spanning xa..xb and ya..yb, wound towards `dir`
// (-1 for -Z, +1 for +Z).
function sideQuad(xa, xb, z, ya, yb, dir, colour) {
  const pts =
    dir < 0
      ? [[xa, ya, z], [xa, yb, z], [xb, yb, z], [xb, ya, z]]
      : [[xa, ya, z], [xb, ya, z], [xb, yb, z], [xa, yb, z]];
  return { pts, colour };
}

// The deck: a steel slab in spans of at most 6 m, top at deckTop.
function deckFaces() {
  const faces = [];
  const n = Math.round((x1 - x0) / SPAN);
  for (let i = 0; i < n; i++) {
    const xa = x0 + i * SPAN;
    const xb = xa + SPAN;
    faces.push(topQuad(xa, xb, deckTop, -deckHalfW, deckHalfW, STEEL));
    faces.push(sideQuad(xa, xb, -deckHalfW, deckBot, deckTop, -1, STEEL_LIT));
    faces.push(sideQuad(xa, xb, deckHalfW, deckBot, deckTop, 1, STEEL));
  }
  return faces;
}

// Snow shoulders: thin crisp shelves of snow along both deck edges, outside
// the sleepers. The height wanders a little per span so the line is not a
// perfectly even band.
function shoulderFaces() {
  const faces = [];
  const n = Math.round((x1 - x0) / SPAN);
  for (let i = 0; i < n; i++) {
    const xa = x0 + i * SPAN;
    const xb = xa + SPAN;
    for (const s of [-1, 1]) {
      const sh = 0.12 + 0.06 * hash2(i, s + 2);
      const y = deckTop + sh;
      const zi = s * 1.35;
      const zo = s * deckHalfW;
      faces.push(topQuad(xa, xb, y, Math.min(zi, zo), Math.max(zi, zo), SNOW));
      faces.push(sideQuad(xa, xb, zo, deckTop, y, s, SNOW));
      faces.push(sideQuad(xa, xb, zi, deckTop, y, -s, SNOW));
    }
  }
  return faces;
}

// The two rails in spans of at most 6 m, with a brighter top: the twin
// highlights that read as moonlit steel from afar.
function railFaces() {
  const faces = [];
  const n = Math.round((x1 - x0) / SPAN);
  for (let i = 0; i < n; i++) {
    const xa = x0 + i * SPAN;
    const xb = xa + SPAN;
    for (const s of [-1, 1]) {
      const za = s * railZ - railHalfW;
      const zb = s * railZ + railHalfW;
      faces.push(topQuad(xa, xb, railTop, za, zb, RAIL_TOP));
      faces.push(sideQuad(xa, xb, s * railZ - s * railHalfW, deckTop, railTop, -s, RAIL));
      faces.push(sideQuad(xa, xb, s * railZ + s * railHalfW, deckTop, railTop, s, RAIL));
    }
  }
  return faces;
}

// Wood sleepers at about 0.9 m pitch under the rails. Each is a top, a -Z side
// and a +X end; distance fades them through the shade's haze.
function sleeperFaces() {
  const faces = [];
  const n = Math.floor((x1 - 0.9 - 0.45) / sleeperPitch) + 1;
  for (let k = 0; k < n; k++) {
    const x = 0.45 + k * sleeperPitch;
    const xA = x - 0.11;
    const xB = x + 0.11;
    faces.push(topQuad(xA, xB, SLEEPER_TOP, -1.05, 1.05, WOOD));
    faces.push(sideQuad(xA, xB, -1.05, deckTop, SLEEPER_TOP, -1, WOOD));
    // +X end, wound towards +X.
    faces.push({
      pts: [[xB, deckTop, -1.05], [xB, SLEEPER_TOP, -1.05], [xB, SLEEPER_TOP, 1.05], [xB, deckTop, 1.05]],
      colour: WOOD,
    });
  }
  return faces;
}

// The lattice girder under the deck: a chord along both sides with a zigzag
// diagonal reaching up to the deck underside, in spans of at most 6 m.
function girderFaces() {
  const faces = [];
  const n = Math.round((x1 - x0) / SPAN);
  for (let i = 0; i < n; i++) {
    const xa = x0 + i * SPAN;
    const xb = xa + SPAN;
    for (const s of [-1, 1]) {
      const z = s * 2.2;
      faces.push(...beam([xa, GIRDER_Y, z], [xb, GIRDER_Y, z], 0.24, 0.24, [0, 0, 1]));
      const up = i % 2 === 0;
      faces.push(
        ...beam(
          [xa, up ? GIRDER_Y : GIRDER_TOP, z],
          [xb, up ? GIRDER_TOP : GIRDER_Y, z],
          0.18, 0.18, [0, 0, 1],
        ),
      );
    }
  }
  return faces;
}

// The z of a pier leg at height y: the legs splay to pierBaseZ at the ice and
// taper inwards to the truss plane at the deck.
function legZ(y) {
  return pierBaseZ - (pierBaseZ - trussZ) * (y / deckBot);
}

// One pair of piers at x: two inward-tapering legs from y=0, wider masonry
// footings, three horizontal struts and two crossing diagonals between the
// legs.
function pierFaces() {
  const faces = [];
  for (let x = x0; x <= x1; x += pierSpacing) {
    for (const s of [-1, 1]) {
      faces.push(...beam([x, 0, s * pierBaseZ], [x, deckBot, s * trussZ], 0.9, 0.9, [1, 0, 0]));
      const fz = s * pierBaseZ;
      faces.push(...box([x - 0.95, 0, fz - 0.95], [x + 0.95, 1.5, fz + 0.95], STONE));
      for (const y of [8.5, 17, 25.5]) {
        const z = legZ(y);
        faces.push(...beam([x, y, -z], [x, y, z], 0.24, 0.24, [1, 0, 0]));
      }
      const zA = legZ(8.5);
      const zB = legZ(25.5);
      faces.push(...beam([x, 8.5, -zA], [x, 25.5, zB], 0.18, 0.18, [1, 0, 0]));
      faces.push(...beam([x, 8.5, zA], [x, 25.5, -zB], 0.18, 0.18, [1, 0, 0]));
    }
  }
  return faces;
}

// One side of the through-truss: bottom and top chords in spans of at most
// 6 m, an upright at every 12 m joint, one slanted diagonal per bay
// alternating direction, rivet plates at the upright-chord joints, and a thin
// crisp snow line on the top chords. `near` builds the -Z side, which stops at
// trussBothEnd; the far side runs the full length.
function trussFaces(near) {
  const faces = [];
  const z = near ? -trussZ : trussZ;
  const xEnd = near ? trussBothEnd : x1;
  const nSpans = Math.round((xEnd - x0) / SPAN);
  for (let i = 0; i < nSpans; i++) {
    const xa = x0 + i * SPAN;
    const xb = xa + SPAN;
    faces.push(...beam([xa, trussY0, z], [xb, trussY0, z], beamW, beamW, [0, 0, 1]));
    faces.push(...beam([xa, trussY1, z], [xb, trussY1, z], beamW, beamW, [0, 0, 1]));
    const ySnow = trussY1 + beamW / 2 + 0.012;
    faces.push(
      topQuad(xa, xb, ySnow, z - beamW / 2, z + beamW / 2, SNOW),
    );
  }
  for (let x = x0; x <= xEnd; x += bay) {
    faces.push(...beam([x, trussY0, z], [x, trussY1, z], beamW, beamW, [1, 0, 0]));
    for (const y of [trussY0, trussY1]) {
      for (const side of [-1, 1]) {
        const zz = z + side * (beamW / 2 + 0.03);
        faces.push(sideQuad(x - 0.28, x + 0.28, zz, y - 0.21, y + 0.21, side, PLATE));
      }
    }
  }
  for (let k = 0; k * bay < xEnd; k++) {
    const xa = k * bay;
    const xb = xa + bay;
    if (k % 2 === 0) {
      faces.push(...beam([xa, trussY0, z], [xb, trussY1, z], beamW, beamW, [0, 0, 1]));
    } else {
      faces.push(...beam([xa, trussY1, z], [xb, trussY0, z], beamW, beamW, [0, 0, 1]));
    }
  }
  return faces;
}

// --- the cached meshes ---
// Everything is static, so it is built once and the very same array is handed
// out every frame. The far group (far truss, piers, deck, track and girder) is
// drawn behind the train; the near truss is drawn after it, so its diagonals
// occlude the train while the drone is on the -Z side.
let farCache = null;
export function bridgeFarFaces() {
  if (!farCache) {
    farCache = [].concat(
      deckFaces(),
      shoulderFaces(),
      railFaces(),
      sleeperFaces(),
      girderFaces(),
      pierFaces(),
      trussFaces(false),
    );
  }
  return farCache;
}

let nearCache = null;
export function bridgeNearFaces() {
  if (!nearCache) nearCache = trussFaces(true);
  return nearCache;
}

// --- contact shadows ---
// Restrained soft shadows where the piers meet the ice, cast a little along
// the moon's ground direction (+x, +z). Per-pixel on the ice: each pixel's ray
// is unprojected to the y=0 plane and darkened by a quadratic falloff inside
// the ellipse. World-locked, so nothing crawls between frames.
const SHADOW_RX = 3.6;
const SHADOW_RZ = 2.8;
const SHADOW_OFF = 0.9;
const SHADOW_STRENGTH = 0.45;

export function drawPierShadows(buf, cam) {
  const { width, height, data } = buf;
  const [fx, fy, fz] = cam.forward;
  const [rx, ry, rz] = cam.right;
  const [ux, uy, uz] = cam.up;
  const focal = cam.focal;
  const w2 = width / 2;
  const h2 = height / 2;
  const [px, py, pz] = cam.pos;

  for (let x = x0; x <= x1; x += pierSpacing) {
    for (const s of [-1, 1]) {
      const cx = x + SHADOW_OFF;
      const cz = s * pierBaseZ + SHADOW_OFF;
      // Screen-space bounds of the ellipse: project its four world corners.
      let sx0 = Infinity, sx1 = -Infinity, sy0 = Infinity, sy1 = -Infinity;
      let any = false;
      for (const [ex, ez] of [
        [cx - SHADOW_RX, cz - SHADOW_RZ],
        [cx - SHADOW_RX, cz + SHADOW_RZ],
        [cx + SHADOW_RX, cz - SHADOW_RZ],
        [cx + SHADOW_RX, cz + SHADOW_RZ],
      ]) {
        const d = [ex - px, -py, ez - pz];
        const zc = d[0] * fx + d[1] * fy + d[2] * fz;
        if (zc <= cam.near) continue;
        const xc = d[0] * rx + d[1] * ry + d[2] * rz;
        const yc = d[0] * ux + d[1] * uy + d[2] * uz;
        const sx = w2 + (focal * xc) / zc;
        const sy = h2 - (focal * yc) / zc;
        any = true;
        sx0 = Math.min(sx0, sx); sx1 = Math.max(sx1, sx);
        sy0 = Math.min(sy0, sy); sy1 = Math.max(sy1, sy);
      }
      if (!any) continue;
      const xA = Math.max(0, Math.floor(sx0));
      const xB = Math.min(width - 1, Math.ceil(sx1));
      const yA = Math.max(0, Math.floor(sy0));
      const yB = Math.min(height - 1, Math.ceil(sy1));
      for (let sy = yA; sy <= yB; sy++) {
        const vUp = h2 - sy;
        const row = sy * width * 4;
        for (let sx = xA; sx <= xB; sx++) {
          const hdx = sx - w2;
          const dx = fx * focal + rx * hdx + ux * vUp;
          const dy = fy * focal + ry * hdx + uy * vUp;
          if (dy >= -1e-6) continue; // at or above the horizon: not ice
          const dz = fz * focal + rz * hdx + uz * vUp;
          const k = -py / dy;
          const wx = px + dx * k;
          const wz = pz + dz * k;
          const ex = (wx - cx) / SHADOW_RX;
          const ez = (wz - cz) / SHADOW_RZ;
          const d2 = ex * ex + ez * ez;
          if (d2 >= 1) continue;
          const fall = 1 - d2;
          const amt = SHADOW_STRENGTH * fall * fall;
          const i = row + sx * 4;
          data[i] *= 1 - amt;
          data[i + 1] *= 1 - amt * 0.92;
          data[i + 2] *= 1 - amt * 0.8;
        }
      }
    }
  }
}