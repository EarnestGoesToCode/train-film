// The warm interior relight: reflected light, wood grain and soft shadows on
// the cabin's walls, ceiling, aisle runner and the hanging coat, so the flat
// cards read as sculpted places. One reusable relightCabinFace(face, cx, t)
// decorates the small target set with per-point unit normals and a per-pixel
// surface callback; swayFace then inverse-transforms the position it is handed,
// so the detail sticks to the shape instead of sliding with the coach. Nothing
// else is touched: pre-existing surfaces and normals, the skipped faces and the
// public cabinFaces data are preserved, and no geometry changes. The lens
// crosses the opening plane at 25.5 s (timeline.js T_OPEN) and frame 1500 (25 s)
// is still outside; routing the target set through the smooth path costs enough
// to bust the two-second budget if it is engaged that early, so the treatment
// engages only as the lens enters — skipped before T_ENTER, faded in gently over
// T_ENTER..T_FULL — and its fine detail fades with distance. No Node imports;
// browser-safe. No Math.random.

import { clamp, smoothstep } from './mathutil.js';
import { coatAngle } from './belongings.js';

// --- the geometry numbers, mirroring cabin.js and belongings.js ---
// Neither module exports them, so they are restated here.
const FLOOR = 33;
const CEIL = 35.85;
const HALF_W = 1.6;
const WALL_MID = 34.92;
const SILL_Y = 33.9;
const COVE_R = 0.35; // radius of the curved ceiling edges (cabin.js COVE_R)
const CEIL_C = [228, 214, 186]; // the flat ceiling colour the coves match to
const ENVELOPE = 1; // LAYER.ENVELOPE in cabin.js
const FURNITURE = 4; // LAYER.FURNITURE in cabin.js

// The coat (belongings.js): it hangs from a brass hook on the far (+Z) wall.
const COAT_X = 1.05;
const HOOK_Y = 35.2;
const HOOK_Z = 1.5;
const COAT_TOP = 35.14;
const COAT_HEM = 33.85;
const COAT_HALF_W = 0.32; // the cast shadow's half-width on the wall

// --- the treatment timing ---
// The smooth path is only paid for once normals are attached, and the lens is
// outside the opening plane until 25.5 s (timeline.js T_OPEN), so the treatment
// is held back until the lens enters: skipped before T_ENTER (frame 1500 at
// 25 s stays on the cheap flat path), faded in gently as the lens crosses,
// fully read by T_FULL. T_ENTER sits at the crossing itself, so the costly
// shading starts exactly when the lens is inside.
const T_ENTER = 25.5; // skipped before this second; the lens is entering
const T_FULL = 26.0; // fully engaged by this second
// Fine detail fades with distance in carriage metres: full within DET_NEAR,
// gone by DET_FAR.
const DET_NEAR = 4;
const DET_FAR = 16;

// --- the amplitudes (ratios of the shaded colour, all subtle) ---
const GRAIN_AMP = 0.055; // the wood grain's waviness
const BOARD_DARK = 0.16; // the baseboard at the foot of the wall
const SILL_DARK = 0.13; // the soft shadow under the projecting sill
const CAST_DARK = 0.2; // the coat's cast shadow on the +Z wall
const CEIL_EDGE = 0.1; // the ceiling darkening toward the coves
const CEIL_GLOW = 0.3; // the warm glow along the two strips
const RUNNER_POOL = 0.16; // the soft pools along the aisle runner
const COAT_FOLD = 0.13; // the fold troughs
const COAT_SHOULDER = 0.1; // the lit upper shoulder
const COAT_HEM_DARK = 0.17; // the shadowed hem

// The scratch the surfaces write their result into, so a pixel costs no
// allocation. rasterTri reads the returned colour before the next call.
const SCRATCH_RGB = [0, 0, 0];

// --- classification ---

// What this face is, or null when it is not one of the target set. The wall,
// ceiling and runner are the envelope; the coat is furniture cloth near the
// hook. Gold accents (buttons, scarf, hook) are furniture too but are not
// cloth, so they are left alone.
function classify(face, cx) {
  const pts = face.pts;
  const n = pts.length;
  let minY = Infinity;
  let maxY = -Infinity;
  let zMin = Infinity;
  let zMax = -Infinity;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
    if (p[2] < zMin) zMin = p[2];
    if (p[2] > zMax) zMax = p[2];
    sx += p[0];
    sy += p[1];
    sz += p[2];
  }
  const layer = face.layer;
  // The side walls: every point on one and the same |z| = HALF_W plane. The
  // end walls reach from -HALF_W to +HALF_W, so the signed spread rules them
  // out: they carry no sill and no coat, and are left exactly as they were.
  const az = zMax < 0 ? -zMax : zMax;
  if (
    layer === ENVELOPE &&
    zMax - zMin < 0.01 &&
    az > HALF_W - 0.01 &&
    az < HALF_W + 0.01
  ) {
    return {
      kind: 'wall',
      wood: maxY <= WALL_MID + 0.05,
      plusZ: sz > 0,
    };
  }
  // The ceiling and its coves: the envelope faces at or above the cove base.
  if (layer === ENVELOPE && minY >= CEIL - 0.36) {
    return { kind: 'ceiling' };
  }
  // The aisle runner and its gold border lines, just above the floor.
  if (layer === ENVELOPE && minY >= FLOOR + 0.01 && maxY <= FLOOR + 0.03) {
    return { kind: 'runner' };
  }
  // The coat cloth: furniture whose centre sits by the hook and whose colour is
  // the deep burgundy wool rather than a gold accent.
  if (layer === FURNITURE) {
    const cxc = sx / n;
    const cyc = sy / n;
    const czc = sz / n;
    if (
      cxc >= cx + COAT_X - 0.44 &&
      cxc <= cx + COAT_X + 0.44 &&
      cyc >= COAT_HEM - 0.05 &&
      cyc <= COAT_TOP + 0.2 &&
      czc >= 0.9 &&
      czc <= 1.75
    ) {
      const col = face.colour;
      if (col[0] < 150 && col[0] > col[1] && col[0] > col[2]) {
        return { kind: 'coat' };
      }
    }
  }
  return null;
}

// One unit normal per point, from the face's own winding, so a flat face reads
// as one smooth plane and the smooth path can carry it.
function attachNormals(face) {
  const p = face.pts;
  const ax = p[1][0] - p[0][0];
  const ay = p[1][1] - p[0][1];
  const az = p[1][2] - p[0][2];
  const bx = p[2][0] - p[0][0];
  const by = p[2][1] - p[0][1];
  const bz = p[2][2] - p[0][2];
  let nx = ay * bz - az * by;
  let ny = az * bx - ax * bz;
  let nz = ax * by - ay * bx;
  const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
  nx /= l;
  ny /= l;
  nz /= l;
  const normals = [];
  for (let i = 0; i < p.length; i++) normals.push([nx, ny, nz]);
  face.normals = normals;
}

// The ceiling and its coves, which a flat normal per facet would cut into four
// sharply separated stripes on each side. The coves are quarter rounds of
// COVE_R joining the flat ceiling at |z| = HALF_W - COVE_R to the wall at
// |z| = HALF_W, so a vertex normal on the arc points from the arc's centre
// (y = CEIL - COVE_R, z = sign(z) * (HALF_W - COVE_R)) back out: straight down
// [0,-1,0] at the cove base and inward horizontal at the wall. The normal is a
// pure function of the vertex position, so facets that meet at a boundary
// compute the same normal there and the gradient is continuous; each normal is
// a unit vector by construction.
function attachCeilNormals(face) {
  const p = face.pts;
  const cy = CEIL - COVE_R;
  const cz = HALF_W - COVE_R;
  const normals = [];
  for (let i = 0; i < p.length; i++) {
    const sz = p[i][2] < 0 ? -1 : 1;
    const dy = p[i][1] - cy;
    const dz = p[i][2] - sz * cz;
    const l = Math.sqrt(dy * dy + dz * dz) || 1;
    normals.push([0, -dy / l, -dz / l]);
  }
  face.normals = normals;
}

// --- the per-pixel surfaces ---

// The wall: rich wavy wood grain below the cream line, a darker baseboard at
// the foot, a soft shadow under the projecting sill, and on the +Z wall the
// coat's soft cast shadow.
function makeWallSurface(cx, g, wood, plusZ) {
  const coatX = cx + COAT_X;
  return function surface(rgb, pos, normal, depth, cam) {
    const amt = g * smoothstep(DET_FAR, DET_NEAR, depth);
    if (amt <= 0) return rgb;
    const x = pos[0];
    const y = pos[1];
    let m = 1;
    if (wood) {
      const grain = Math.sin((x - cx) * 8 + Math.sin(y * 1.9) * 1.1);
      m *= 1 + GRAIN_AMP * amt * grain;
      const board = smoothstep(FLOOR + 0.3, FLOOR, y);
      m *= 1 - BOARD_DARK * board * amt;
      const sill =
        smoothstep(SILL_Y + 0.06, SILL_Y - 0.02, y) *
        smoothstep(SILL_Y - 0.62, SILL_Y - 0.3, y);
      m *= 1 - SILL_DARK * sill * amt;
    }
    if (plusZ) {
      const dx = (x - coatX) / COAT_HALF_W;
      const sh =
        clamp(1 - dx * dx, 0, 1) *
        smoothstep(COAT_HEM - 0.15, COAT_HEM + 0.05, y) *
        (1 - smoothstep(COAT_TOP - 0.05, COAT_TOP + 0.15, y));
      m *= 1 - CAST_DARK * sh * amt;
    }
    if (m === 1) return rgb;
    SCRATCH_RGB[0] = rgb[0] * m;
    SCRATCH_RGB[1] = rgb[1] * m;
    SCRATCH_RGB[2] = rgb[2] * m;
    return SCRATCH_RGB;
  };
}

// The ceiling and its coves: the faceted lighting blended to a continuous
// gradient, a warm glow along the two strips, and the corners a shade darker.
function makeCeilSurface(g) {
  return function surface(rgb, pos, normal, depth, cam) {
    const amt = g * smoothstep(DET_FAR, DET_NEAR, depth);
    if (amt <= 0) return rgb;
    const az = pos[2] < 0 ? -pos[2] : pos[2];
    const edge = smoothstep(0.45, 1.25, az);
    const dm = 1 - CEIL_EDGE * edge * amt;
    const d = az - 0.8;
    const glow = clamp(1 - (d * d) / 0.16, 0, 1);
    if (glow <= 0) {
      SCRATCH_RGB[0] = rgb[0] * dm;
      SCRATCH_RGB[1] = rgb[1] * dm;
      SCRATCH_RGB[2] = rgb[2] * dm;
      return SCRATCH_RGB;
    }
    const ga = CEIL_GLOW * glow * amt;
    SCRATCH_RGB[0] = rgb[0] * dm + (255 - rgb[0] * dm) * ga * 0.5;
    SCRATCH_RGB[1] = rgb[1] * dm + (255 - rgb[1] * dm) * ga * 0.35;
    SCRATCH_RGB[2] = rgb[2] * dm + (255 - rgb[2] * dm) * ga * 0.15;
    return SCRATCH_RGB;
  };
}

// The aisle runner: soft pools of warm light along its length.
function makeRunnerSurface(cx, g) {
  return function surface(rgb, pos, normal, depth, cam) {
    const amt = g * smoothstep(DET_FAR, DET_NEAR, depth);
    if (amt <= 0) return rgb;
    const az = pos[2] < 0 ? -pos[2] : pos[2];
    const cross = clamp(1 - az / 0.55, 0, 1);
    const along = 0.6 + 0.4 * Math.sin((pos[0] - cx) * 0.9 + 1.3);
    const pa = RUNNER_POOL * cross * along * amt;
    SCRATCH_RGB[0] = rgb[0] + (150 - rgb[0]) * pa;
    SCRATCH_RGB[1] = rgb[1] + (110 - rgb[1]) * pa;
    SCRATCH_RGB[2] = rgb[2] + (70 - rgb[2]) * pa;
    return SCRATCH_RGB;
  };
}

// The burgundy cloth: 4-6 soft folds sculpted in coat-local coordinates (the
// hook's swing is undone first so the folds stay on the cloth), a lit upper
// shoulder and a shadowed hem. The gold accents are never handed here.
function makeCoatSurface(cx, g, t) {
  const a = coatAngle(t);
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const coatX = cx + COAT_X;
  const invH = 1 / (COAT_TOP - COAT_HEM);
  return function surface(rgb, pos, normal, depth, cam) {
    const amt = g * smoothstep(DET_FAR, DET_NEAR, depth);
    if (amt <= 0) return rgb;
    // Undo the hook's swing about the x axis to get coat-local coordinates.
    const dy = pos[1] - HOOK_Y;
    const dz = pos[2] - HOOK_Z;
    const yl = HOOK_Y + dy * ca + dz * sa;
    const dx = pos[0] - coatX;
    const v = (COAT_TOP - yl) * invH; // 0 at the collar, 1 at the hem
    let m = 1;
    m *= 1 + COAT_SHOULDER * smoothstep(0.3, 0.02, v) * amt;
    m *= 1 - COAT_HEM_DARK * smoothstep(0.7, 0.98, v) * amt;
    const fold = Math.sin(dx * 34 + Math.sin(v * 2.6) * 0.8);
    m *= 1 - COAT_FOLD * smoothstep(0.25, 1, -fold) * amt;
    SCRATCH_RGB[0] = rgb[0] * m;
    SCRATCH_RGB[1] = rgb[1] * m;
    SCRATCH_RGB[2] = rgb[2] * m;
    return SCRATCH_RGB;
  };
}

// Relight one cabin face in place: attach unit normals and a surface when it is
// one of the target set, and leave every other face (and any face that already
// carries a surface or normals) exactly as it was. Returns the face.
export function relightCabinFace(face, cx, t) {
  // The engagement amount. Zero before the lens enters, so no normals are
  // attached and the frame stays on the cheap flat path; it rises smoothly as
  // the lens crosses the opening plane and is one by T_FULL.
  const g = smoothstep(T_ENTER, T_FULL, t);
  if (g <= 0) return face;
  if (face.surface || face.normals) return face;
  const info = classify(face, cx);
  if (!info) return face;
  if (info.kind === 'ceiling') {
    // Blend the coves to one continuous gradient, and match their base colour
    // to the flat ceiling as the treatment engages, so the curved edge does not
    // jump against it.
    attachCeilNormals(face);
    const col = face.colour;
    face.colour = [
      col[0] + (CEIL_C[0] - col[0]) * g,
      col[1] + (CEIL_C[1] - col[1]) * g,
      col[2] + (CEIL_C[2] - col[2]) * g,
    ];
    face.surface = makeCeilSurface(g);
  } else {
    attachNormals(face);
    if (info.kind === 'wall') {
      face.surface = makeWallSurface(cx, g, info.wood, info.plusZ);
    } else if (info.kind === 'runner') {
      face.surface = makeRunnerSurface(cx, g);
    } else {
      face.surface = makeCoatSurface(cx, g, t);
    }
  }
  return face;
}