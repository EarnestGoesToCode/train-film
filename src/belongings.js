// The unattended belongings: the evidence that the carriage was recently
// occupied. Real world geometry in the same coordinates as cabin.js, so the
// coach sway is applied to all of it exactly once (scene.js sways every cabin
// face). Every secondary movement reads swayAt(t): the hand straps swing in
// phase with the sway roll at about eight times its amplitude, the coat swings
// 0.2 s behind them, the cup's liquid tilts against the roll, and the
// newspaper's free edge lifts and settles on the draught. No people. No Node
// imports; browser-safe. No Math.random.

import { box, frustum } from './mesh.js';
import { swayAt, SWAY } from './sway.js';
import { clamp } from './mathutil.js';
import { sheetSurface, inkSurface, pictureSurface } from './newsprint.js';

// The one set of numbers.
export const STRAP_X = Object.freeze([1.6, 3.1, 4.6, 6.1, 7.6]);
export const STRAP_GAIN = 8; // strap swing is ~8x the sway roll
export const COAT_LAG = 0.2; // the coat swings 0.2 s behind the straps
export const LIQUID_GAIN = 6; // the liquid tilt, amplified against the roll
export const PAGE_LIFT = 0.09; // the newspaper's free edge lift, metres

const RAIL_Y = 35.48;
const RAIL_Z = 0.58;
const RAIL_X0 = -8.6;
const RAIL_X1 = 8.6;
const HANGER_DROP = 0.28; // rail to the top of the loop
const STRAP_LEN = 0.55; // rail to the bottom of the loop
const LOOP_W = 0.06; // half-width of the hand loop
const BAR = 0.022; // thickness of the loop bars

// The coat hangs from a brass hook on the far (+Z) wall: a collar at the top,
// sloped shoulders flaring from ±0.09 m at the collar to ±0.28 m below, a body
// down to the hem, and tapered sleeves angled out to ±0.36 m at the cuffs.
const COAT_X = 1.05;
const COAT_Z = 1.38;
const HOOK = [COAT_X, 35.2, 1.5];
const COAT_TOP = 35.14;
const COAT_HEM = 33.85;
const SHOULDER_Y = 34.86; // the shoulder line the flare ends at
const SLEEVE_TOP = 34.9;
const SLEEVE_CUFF = 33.98;

// The table and cup under the far centre window. The cup carries a positive
// bias of about two metres, so the painter puts it in front of the tabletop it
// stands on at every camera angle.
const TABLE_TOP = 33.82;
const CUP = [0.1, 1.1]; // [x, z] of the cup's axis
const CUP_Y0 = TABLE_TOP;
const CUP_Y1 = 33.925;
const CUP_R0 = 0.032;
const CUP_R1 = 0.045;
const CUP_BIAS = 2;
const LIQUID_Y = CUP_Y0 + (CUP_Y1 - CUP_Y0) / 2; // half full
const LIQUID_R = (CUP_R0 + CUP_R1) / 2;

// The newspaper, draped over the headrest of the -Z seat at row 2.5.
const PAPER_X = 2.0; // the headrest's lens-side edge
const PAPER_TOP = 34.64;
const PAPER_HEM = 34.16; // the free edge at rest
const PAPER_Z0 = -1.3;
const PAPER_Z1 = -0.7;

// The wet patch by the end door.
const WET_X = 9.3;
const WET_Y = 33.03;

// --- the palette ---
const RAIL_C = [196, 152, 74]; // brass
const MOUNT_C = [58, 60, 68]; // dark metal mounts
const LEATHER = [92, 60, 36]; // the hangers
const LOOP_C = [158, 120, 62]; // the handles
const GOLD_C = [236, 198, 122]; // the highlights they catch
const COAT_C = [104, 30, 42]; // deep burgundy wool
const COAT_DARK = [82, 22, 34]; // its shaded parts
const COAT_FOLD = [66, 16, 28]; // the folds
const SCARF_C = [198, 190, 168]; // the contrasting scarf
const BUTTON_C = [214, 170, 86]; // brass buttons
const HOOK_C = [196, 152, 74]; // the brass hook
const TABLE_C = [116, 78, 46]; // wooden table
const TABLE_DARK = [86, 56, 34];
const CUP_C = [238, 228, 206]; // ivory paper
const BAND_C = [148, 58, 48]; // the coloured band
const LIQUID_C = [58, 36, 24]; // dark liquid
const PAPER_C = [232, 226, 208]; // cream newsprint
const INK_C = [44, 40, 38];
const PIC_C = [120, 116, 110]; // the picture block
const CREASE_C = [196, 188, 168]; // the central crease, paper in shadow
const WET_C = [[22, 12, 12], [18, 10, 10], [24, 14, 14]];
const GLINT_C = [128, 118, 100];

const FURNITURE = 4; // LAYER.FURNITURE in cabin.js

// --- the movements, all read from the one sway ---

// The hand straps: every strap swings about the X axis through its own pivot,
// in phase with the sway roll and at about eight times its amplitude. One
// function of t, so all straps share the phase exactly.
export function strapAngle(t) {
  return STRAP_GAIN * swayAt(t).roll;
}

// The coat swings 0.2 s behind the straps.
export function coatAngle(t) {
  return strapAngle(t - COAT_LAG);
}

// The liquid surface: the cup rolls with the coach, the liquid stays level, so
// relative to the cup it tilts against the roll — amplified so the small roll
// reads on screen.
export function liquidTilt(t) {
  return -LIQUID_GAIN * swayAt(t).roll;
}

// The newspaper's free edge: it lifts on the draught and settles, a shaped
// read of the same sway signal, squared so the rise is quick and the settle
// long. Bounded 0..PAGE_LIFT.
export function pageLift(t) {
  const roll = swayAt(t).roll;
  const u = clamp(0.5 + roll / (2 * (SWAY.rollAmt + SWAY.roll2Amt)), 0, 1);
  return PAGE_LIFT * u * u;
}

// --- the helpers ---

// Rotates points about the X axis through a pivot, by `angle` radians. The
// same convention as swayPoint, for any pivot z.
function swingX(pts, pivot, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const py = pivot[1];
  const pz = pivot[2];
  return pts.map(([x, y, z]) => {
    const dy = y - py;
    const dz = z - pz;
    return [x, py + dy * c - dz * s, pz + dy * s + dz * c];
  });
}

// A quad in the Y-Z plane at x, wound to face -X (towards the lens down the
// aisle). ya < yb and za < zb.
function quadYZ(x, ya, yb, za, zb, colour, bias) {
  return {
    pts: [[x, ya, zb], [x, yb, zb], [x, yb, za], [x, ya, za]],
    colour,
    layer: FURNITURE,
    bias,
  };
}

// A quad in the X-Y plane at z, wound to face -Z (into the cabin from a wall).
// xa < xb and ya < yb.
function quadXY(xa, xb, ya, yb, z, colour, bias) {
  return {
    pts: [[xb, ya, z], [xa, ya, z], [xa, yb, z], [xb, yb, z]],
    colour,
    layer: FURNITURE,
    bias,
  };
}

// A quad facing up at y. xa < xb and za < zb.
function quadUp(xa, xb, za, zb, y, colour, bias) {
  return {
    pts: [[xa, y, za], [xa, y, zb], [xb, y, zb], [xb, y, za]],
    colour,
    layer: FURNITURE,
    bias,
  };
}

// --- the rails, mounts and hand straps ---

function railFaces(cx) {
  const faces = [];
  for (const s of [-1, 1]) {
    const z = s * RAIL_Z;
    faces.push(
      ...box([cx + RAIL_X0, RAIL_Y - 0.03, z - 0.03], [cx + RAIL_X1, RAIL_Y + 0.03, z + 0.03], RAIL_C).map(
        (f) => ({ ...f, layer: FURNITURE, bias: 0 }),
      ),
    );
    // A mount from the rail up to the ceiling at each strap position.
    for (const lx of STRAP_X) {
      faces.push(quadYZ(cx + lx, RAIL_Y + 0.03, 35.85, z - 0.022, z + 0.022, MOUNT_C, 0));
    }
  }
  return faces;
}

// One hanging strap: a leather hanger from the rail and an open hand-sized
// loop below it, both swinging about the X axis through the pivot at the rail,
// in the shared phase. The loop catches a gold highlight on its top bar.
function strapFaces(cx, lx, s, t) {
  const z = s * RAIL_Z;
  const x = cx + lx;
  const pivot = [x, RAIL_Y, z];
  const a = strapAngle(t);
  const yHang = RAIL_Y - HANGER_DROP; // the hanger's bottom
  const yLoop = RAIL_Y - STRAP_LEN; // the loop's bottom
  const faces = [];
  const add = (face) => {
    faces.push({ ...face, pts: swingX(face.pts, pivot, a) });
  };
  // The leather hanger.
  add(quadYZ(x, yHang, RAIL_Y, z - 0.017, z + 0.017, LEATHER, 2));
  // The open loop: top and bottom bars, then the two sides.
  add(quadYZ(x, yHang - BAR, yHang, z - LOOP_W, z + LOOP_W, LOOP_C, 2));
  add(quadYZ(x, yLoop, yLoop + BAR, z - LOOP_W, z + LOOP_W, LOOP_C, 2));
  add(quadYZ(x, yLoop + BAR, yHang - BAR, z - LOOP_W, z - LOOP_W + BAR, LOOP_C, 2));
  add(quadYZ(x, yLoop + BAR, yHang - BAR, z + LOOP_W - BAR, z + LOOP_W, LOOP_C, 2));
  // The gold highlight the handle catches, a shade in front of the top bar.
  add(quadYZ(x - 0.006, yHang - BAR, yHang - 0.004, z - LOOP_W + BAR, z + LOOP_W - BAR, GOLD_C, 3));
  return faces;
}

// --- the coat ---

// A trapezoid in the X-Y plane at z, wound to face -Z: the bottom edge
// (xa0..xb0 at ya) is narrower or wider than the top (xa1..xb1 at yb).
function trapXY(xa0, xb0, xa1, xb1, ya, yb, z, colour, bias) {
  return {
    pts: [[xb0, ya, z], [xa0, ya, z], [xa1, yb, z], [xb1, yb, z]],
    colour,
    layer: FURNITURE,
    bias,
  };
}

// A triangle in the X-Y plane at z, wound to face -Z.
function triXY(pa, pb, pc, z, colour, bias) {
  return { pts: [[pa[0], pa[1], z], [pb[0], pb[1], z], [pc[0], pc[1], z]], colour, layer: FURNITURE, bias };
}

// The deep burgundy coat on its brass hook on the far wall, swinging 0.2 s
// behind the straps: sloped shoulders flaring from the narrow collar to the
// shoulder line, tapered sleeves angled out to the cuffs, triangular lapels,
// folds, brass buttons and a contrasting scarf with angled ends. The hook stays
// on the wall; everything hanging swings together about the hook's X axis.
function coatFaces(cx, t) {
  const a = coatAngle(t);
  const z = COAT_Z;
  const x0 = cx + COAT_X; // the coat's world x; the hook's x is unused by the swing
  const swing = (face) => ({ ...face, pts: swingX(face.pts, HOOK, a) });
  const faces = [
    // The brass hook: a plate on the wall and an arm that carries the coat.
    quadXY(x0 - 0.05, x0 + 0.05, 35.14, 35.26, 1.56, HOOK_C, 1),
    quadXY(x0 - 0.03, x0 + 0.03, 35.17, 35.23, 1.47, HOOK_C, 1),
  ];
  // The body, from the shoulder line down to the hem.
  faces.push(swing(quadXY(x0 - 0.28, x0 + 0.28, COAT_HEM, SHOULDER_Y, z, COAT_C, 0)));
  // The sloped shoulders, flaring from ±0.09 m at the collar to ±0.28 m below.
  faces.push(swing(trapXY(x0 - 0.28, x0 + 0.28, x0 - 0.09, x0 + 0.09, SHOULDER_Y, COAT_TOP, z, COAT_C, 1)));
  // The tapered sleeves, angled out to ±0.36 m at the cuffs.
  faces.push(swing(trapXY(x0 - 0.42, x0 - 0.3, x0 - 0.3, x0 - 0.16, SLEEVE_CUFF, SLEEVE_TOP, z - 0.006, COAT_DARK, 2)));
  faces.push(swing(trapXY(x0 + 0.3, x0 + 0.42, x0 + 0.16, x0 + 0.3, SLEEVE_CUFF, SLEEVE_TOP, z - 0.006, COAT_DARK, 2)));
  // The contrasting triangular lapels, from the collar down to the chest.
  faces.push(swing(triXY([x0 - 0.05, 35.06], [x0 - 0.07, 34.52], [x0 - 0.24, 34.86], z - 0.012, COAT_DARK, 3)));
  faces.push(swing(triXY([x0 + 0.05, 35.06], [x0 + 0.24, 34.86], [x0 + 0.07, 34.52], z - 0.012, COAT_DARK, 3)));
  // The folds down the front.
  faces.push(swing(quadXY(x0 - 0.065, x0 - 0.045, 33.92, 34.9, z - 0.008, COAT_FOLD, 3)));
  faces.push(swing(quadXY(x0 + 0.045, x0 + 0.065, 33.92, 34.9, z - 0.008, COAT_FOLD, 3)));
  // Three brass buttons down the front.
  for (const by of [34.3, 34.6, 34.9]) {
    faces.push(swing(quadXY(x0 - 0.015, x0 + 0.015, by, by + 0.03, z - 0.01, BUTTON_C, 4)));
  }
  // The contrasting scarf: a wrap at the neck and two angled ends hanging down.
  faces.push(swing(quadXY(x0 - 0.13, x0 + 0.13, 34.94, 35.12, z - 0.014, SCARF_C, 4)));
  faces.push(swing(trapXY(x0 - 0.19, x0 - 0.1, x0 - 0.11, x0 - 0.04, 34.33, 34.94, z - 0.018, SCARF_C, 5)));
  faces.push(swing(trapXY(x0 + 0.1, x0 + 0.19, x0 + 0.04, x0 + 0.11, 34.41, 34.94, z - 0.018, SCARF_C, 5)));
  return faces;
}

// --- the table and the cup ---

// A little wooden table under the far centre window, with a single tapered
// ivory paper cup on it: rolled rim, coloured band, and a half-full dark
// liquid whose plane tilts against the roll.
function tableFaces(cx) {
  const faces = [
    quadUp(cx - 0.26, cx + 0.26, 0.92, 1.32, TABLE_TOP, TABLE_C, 0),
    quadXY(cx - 0.26, cx + 0.26, TABLE_TOP - 0.08, TABLE_TOP, 0.92, TABLE_DARK, 1),
    ...box([cx - 0.05, 33.0, 1.07], [cx + 0.05, TABLE_TOP - 0.08, 1.17], TABLE_DARK).map(
      (f) => ({ ...f, layer: FURNITURE, bias: 0 }),
    ),
  ];
  return faces;
}

function cupFaces(cx, t) {
  const [lx, lz] = CUP;
  const centre = [cx + lx, lz];
  const faces = [
    // The tapered body and the rolled rim, a shade higher than before so the
    // band and rim read clearly above the tabletop.
    ...frustum(centre, CUP_Y0, CUP_Y1, CUP_R0, CUP_R1, 6, CUP_C, false).map(
      (f) => ({ ...f, layer: FURNITURE, bias: CUP_BIAS }),
    ),
    ...frustum(centre, CUP_Y1 - 0.004, CUP_Y1 + 0.024, CUP_R1, CUP_R1 + 0.006, 6, CUP_C, false).map(
      (f) => ({ ...f, layer: FURNITURE, bias: CUP_BIAS }),
    ),
  ];
  // The coloured band, a shade proud of the body at its height.
  const rAt = (y) => CUP_R0 + ((CUP_R1 - CUP_R0) * (y - CUP_Y0)) / (CUP_Y1 - CUP_Y0);
  const y0 = 33.862;
  const y1 = 33.884;
  faces.push(
    ...frustum(centre, y0, y1, rAt(y0) + 0.002, rAt(y1) + 0.002, 6, BAND_C, false).map(
      (f) => ({ ...f, layer: FURNITURE, bias: CUP_BIAS }),
    ),
  );
  // The dark liquid: a square surface at half height, its plane tilted against
  // the roll about the X axis through its own centre.
  const tilt = liquidTilt(t);
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  const h = LIQUID_R;
  const corners = [
    [cx + lx - h, LIQUID_Y, lz - h],
    [cx + lx - h, LIQUID_Y, lz + h],
    [cx + lx + h, LIQUID_Y, lz + h],
    [cx + lx + h, LIQUID_Y, lz - h],
  ];
  const pts = corners.map(([x, y, z]) => {
    const dy = y - LIQUID_Y;
    const dz = z - lz;
    return [x, LIQUID_Y + dy * c - dz * s, lz + dy * s + dz * c];
  });
  faces.push({ pts, colour: LIQUID_C, layer: FURNITURE, bias: 0 });
  return faces;
}

// --- the newspaper ---

// A folded-open cream newspaper draped over the headrest of the -Z seat at
// row 2.5: the spread lies on the headrest, the printed page hangs towards the
// lens, and its free edge lifts and settles on the draught. The print stays
// clear of the seat back's tested centre at y = 33.9, and it is bound to the
// moving page: every printed line sits at its rest height plus the fraction of
// the page it covers times the lift, so nothing floats when the hem rises.
function paperFaces(cx, t) {
  const lift = pageLift(t);
  const n = [-1, 0, 0]; // the page and its print face the lens down the aisle
  const faces = [
    // The spread over the headrest.
    quadUp(cx + 2.02, cx + 2.24, -1.34, -0.66, 34.665, PAPER_C, 2),
    // The hanging page: the free edge at PAPER_HEM + lift. Its fold shading
    // and the DAILY masthead are drawn per-pixel by the newsprint surface;
    // the bias clears the brass bar (3) so the bar no longer draws across it.
    {
      pts: [
        [cx + PAPER_X - 0.04, PAPER_HEM + lift, PAPER_Z1],
        [cx + PAPER_X, PAPER_TOP, PAPER_Z1],
        [cx + PAPER_X, PAPER_TOP, PAPER_Z0],
        [cx + PAPER_X - 0.04, PAPER_HEM + lift, PAPER_Z0],
      ],
      normals: [n, n, n, n],
      colour: PAPER_C,
      layer: FURNITURE,
      bias: 3.4,
      surface: sheetSurface(lift),
    },
  ];
  // The print, a shade in front of the page: two rules, two columns of narrow
  // lines with ragged ends and a picture block, each with aligned normals and
  // a newsprint surface. The masthead is drawn on the page itself.
  const px = cx + PAPER_X - 0.046;
  const v = (y) => (PAPER_TOP - y) / (PAPER_TOP - PAPER_HEM);
  const ink = inkSurface(lift);
  const print = (ya, yb, za, zb, colour, surface = ink) => {
    const f = quadYZ(px, ya + v(ya) * lift, yb + v(yb) * lift, za, zb, colour, 3.7);
    f.normals = [n, n, n, n];
    f.surface = surface;
    faces.push(f);
  };
  print(34.495, 34.51, -1.27, -0.73, INK_C); // rule under the masthead
  print(34.26, 34.275, -1.27, -0.73, INK_C); // rule above the columns
  // The two columns: ten rows of narrow ink lines each, their lengths varying
  // so the column ends are ragged.
  for (let i = 0; i < 10; i++) {
    const ya = 34.28 + i * 0.019;
    const yb = ya + 0.009;
    print(ya, yb, -1.27, -1.27 + 0.17 * (0.55 + 0.45 * (0.5 + 0.5 * Math.sin(i * 2.4 + 0.7))), INK_C);
    print(ya, yb, -0.9, -0.9 + 0.17 * (0.55 + 0.45 * (0.5 + 0.5 * Math.sin(i * 2.4 + 1.9))), INK_C);
  }
  print(34.3, 34.45, -1.06, -0.94, PIC_C, pictureSurface(lift)); // picture block
  // The central crease stays a plain quad: bias 4, the geometry the tests read.
  faces.push(quadYZ(px, 34.24 + v(34.24) * lift, 34.62 + v(34.62) * lift, -1.004, -0.996, CREASE_C, 4));
  return faces;
}

// --- the wet patch ---

// A small irregular dark wet patch with a glint on the floor by the end door:
// melted snow, three skewed quads and a glint of light on it.
function wetPatchFaces(cx) {
  const q = (pts, colour, bias) => ({ pts, colour, layer: FURNITURE, bias });
  const y = WET_Y;
  return [
    q([[cx + 9.05, y, -0.22], [cx + 9.02, y, 0.2], [cx + 9.5, y, 0.14], [cx + 9.55, y, -0.18]], WET_C[0], 0),
    q([[cx + 9.28, y, -0.06], [cx + 9.3, y, 0.3], [cx + 9.7, y, 0.36], [cx + 9.78, y, 0.02]], WET_C[1], 0),
    q([[cx + 9.12, y, 0.08], [cx + 9.16, y, 0.38], [cx + 9.42, y, 0.42], [cx + 9.48, y, 0.12]], WET_C[2], 0),
    q([[cx + 9.36, y + 0.004, 0.04], [cx + 9.34, y + 0.004, 0.14], [cx + 9.5, y + 0.004, 0.12], [cx + 9.52, y + 0.004, 0.06]], GLINT_C, 1),
  ];
}

// Every belonging at time t, in world coordinates, before the coach sway.
export function belongingsFaces(cx, t) {
  const faces = [];
  faces.push(...railFaces(cx));
  for (const lx of STRAP_X) {
    for (const s of [-1, 1]) {
      faces.push(...strapFaces(cx, lx, s, t));
    }
  }
  faces.push(...coatFaces(cx, t));
  faces.push(...tableFaces(cx));
  faces.push(...cupFaces(cx, t));
  faces.push(...paperFaces(cx, t));
  faces.push(...wetPatchFaces(cx));
  return faces;
}