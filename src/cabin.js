// The compartment: the inside of the selected first coach, in the same world
// as the train so the pass-through is only the camera moving. It lives in the
// coach centred on coachX(t); local x runs -10..+10 about that centre. The
// -Z wall's opening (built in train.js) is kept clear here so the lens can
// pass through. No Node imports; browser-safe. No Math.random.

import { box } from './mesh.js';
import { coachX } from './timeline.js';
import { clipX0 } from './train.js';
import { smoothstep } from './mathutil.js';

const FLOOR = 33;
const CEIL = 35.85;
const HALF_W = 1.6;
const COACH_LEN = 20;
// The entry opening, identical to the one train.js cuts in the -Z wall, so the
// lens passes through a real hole: centred at local x = 0, BAY_Y high.
const BAY_W = 1.48;
const BAY_H = 1.28;
const BAY_Y = 34.4;

// Warm, contrasting materials; dressing is a later ticket. `warm` faces are
// lit warmly by the scene's shade wrapper, `emissive` faces glow.
const FLOOR_C = [124, 90, 60];
const CEIL_C = [198, 170, 134];
const WALL_C = [176, 148, 116];
const STRIP_C = [255, 216, 152];
const SEAT_C = [44, 116, 122]; // teal
const SEAT_C2 = [150, 76, 54]; // russet, for the far pair
const DOOR_C = [116, 88, 62];
const NIGHT_C = [26, 34, 54]; // the night showing through the far glass

// The aisle runs along X down the middle; seats sit either side of it.
const AISLE = 0.62; // half-width of the clear aisle

// Painter layers, drawn in this order when the lens is inside: the room
// envelope (walls, ceiling, floor, end caps), then the night panes, then the
// strip lights, then the seats and the door. Every face carries its layer so
// the order is explicit and not left to the depth sort, which cannot order
// long coplanar runs or panes that sit in front of the furniture.
const LAYER = { ENVELOPE: 1, PANES: 2, STRIPS: 3, FURNITURE: 4 };
// Metres of sortBias per layer while inside. Outside, every cabin face is
// pushed far behind the train shell so the exterior stays in front.
const BIAS = { 1: 10, 2: 20, 3: 26, 4: 32 };
const OUTSIDE_BIAS = -1000;

// Stamps a layer onto a group of faces.
function tagged(faces, layer) {
  for (const f of faces) f.layer = layer;
  return faces;
}

// Split a long floor/ceiling/wall run into segments so the painter's order is
// stable: each segment is a separate face. `y` is the height, `z0`/`z1` the
// depth, `up` the facing (+1 for the floor, -1 for the ceiling).
function slab(cx, y, z0, z1, up, colour, tag) {
  const faces = [];
  const seg = 5;
  for (let i = 0; i < 4; i++) {
    const x0 = cx - COACH_LEN / 2 + i * seg;
    const x1 = x0 + seg;
    const pts = up > 0
      ? [[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]]
      : [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]];
    faces.push({ pts, colour, ...tag });
  }
  return faces;
}

// A vertical wall run at a fixed z, facing `dir` (-1 for the -Z wall's inner
// face, +1 for the +Z wall's inner face), split into segments.
function wall(cx, z, dir, colour) {
  const faces = [];
  const seg = 5;
  for (let i = 0; i < 4; i++) {
    const x0 = cx - COACH_LEN / 2 + i * seg;
    const x1 = x0 + seg;
    const pts = dir < 0
      ? [[x0, FLOOR, z], [x1, FLOOR, z], [x1, CEIL, z], [x0, CEIL, z]]
      : [[x1, FLOOR, z], [x0, FLOOR, z], [x0, CEIL, z], [x1, CEIL, z]];
    faces.push({ pts, colour, warm: true });
  }
  return faces;
}

// The -Z wall's inner face as four strips around the entry opening (local
// x = 0), wound to face +Z (into the cabin) so the opening stays a real hole.
function wallOpening(cx, z, colour) {
  const x0 = cx - COACH_LEN / 2;
  const x1 = cx + COACH_LEN / 2;
  const ox0 = cx - BAY_W / 2;
  const ox1 = cx + BAY_W / 2;
  const oy0 = BAY_Y - BAY_H / 2;
  const oy1 = BAY_Y + BAY_H / 2;
  const q = (pts) => ({ pts, colour, warm: true });
  return [
    q([[x0, FLOOR, z], [ox0, FLOOR, z], [ox0, CEIL, z], [x0, CEIL, z]]),
    q([[ox1, FLOOR, z], [x1, FLOOR, z], [x1, CEIL, z], [ox1, CEIL, z]]),
    q([[ox0, FLOOR, z], [ox1, FLOOR, z], [ox1, oy0, z], [ox0, oy0, z]]),
    q([[ox0, oy1, z], [ox1, oy1, z], [ox1, CEIL, z], [ox0, CEIL, z]]),
  ];
}

// Night glass on a wall at `z`: nine panes facing `dir` (into the cabin), each
// `skip` may hide one pane (the entry opening). The colour is passed in so the
// panes can darken to black as the coach reaches the next tunnel.
function nightPanes(cx, z, dir, colour, skip) {
  const faces = [];
  for (let k = -4; k <= 4; k++) {
    const lx = k * 2;
    if (lx === skip) continue;
    const x0 = cx + lx - 0.62;
    const x1 = cx + lx + 0.62;
    const pts = dir < 0
      ? [[x1, 33.9, z], [x0, 33.9, z], [x0, 34.9, z], [x1, 34.9, z]]
      : [[x0, 33.9, z], [x1, 33.9, z], [x1, 34.9, z], [x0, 34.9, z]];
    faces.push({ pts, colour, night: true });
  }
  return faces;
}

// The two end walls, each facing into the cabin, closing the compartment. The
// +X end carries the door (built separately); the wall behind it is solid.
function endWalls(cx, colour) {
  const x0 = cx - COACH_LEN / 2;
  const x1 = cx + COACH_LEN / 2;
  return [
    { pts: [[x0, FLOOR, -HALF_W], [x0, CEIL, -HALF_W], [x0, CEIL, HALF_W], [x0, FLOOR, HALF_W]], colour, warm: true },
    { pts: [[x1, FLOOR, HALF_W], [x1, CEIL, HALF_W], [x1, CEIL, -HALF_W], [x1, FLOOR, -HALF_W]], colour, warm: true },
  ];
}

// One seat: a cushion and a back, either side of the aisle, the back square
// to X so the seat faces along X. `side` is -1 (the -Z side) or +1.
function seat(cx, lx, side, colour) {
  const faces = [];
  const zc = side * (AISLE + 0.45);
  const x = cx + lx;
  // Cushion.
  faces.push(...box([x - 0.26, FLOOR + 0.3, zc - 0.44], [x + 0.26, FLOOR + 0.48, zc + 0.44], colour));
  // Back, outboard side, facing along X.
  faces.push(...box([x - 0.44, FLOOR + 0.48, zc - 0.44], [x - 0.26, FLOOR + 1.1, zc + 0.44], colour));
  return faces;
}

// The compartment faces at time t. The whole set is clipped at the portal
// plane x = 0, so the cabin is drawn only once the coach has emerged. `inside`
// says the lens is in the compartment: the layers are then drawn in order,
// otherwise every face goes behind the train shell.
export function cabinFaces(t, inside = false) {
  const cx = coachX(t);
  const faces = [];

  // Continuous floor and warm ceiling, split for painter order.
  faces.push(...tagged(slab(cx, FLOOR, -HALF_W, HALF_W, 1, FLOOR_C, { warm: true }), LAYER.ENVELOPE));
  faces.push(...tagged(slab(cx, CEIL, -HALF_W, HALF_W, -1, CEIL_C, { warm: true }), LAYER.ENVELOPE));

  // Warm strip lights down the ceiling, either side of the aisle.
  for (const s of [-1, 1]) {
    const z = s * 0.8;
    faces.push({
      pts: [[cx - 9, CEIL - 0.06, z - 0.09], [cx + 9, CEIL - 0.06, z - 0.09], [cx + 9, CEIL - 0.06, z + 0.09], [cx - 9, CEIL - 0.06, z + 0.09]],
      colour: STRIP_C,
      emissive: true,
      layer: LAYER.STRIPS,
    });
  }

  // Side walls (inner faces). The -Z wall is built as strips around the entry
  // opening so the lens passes through a real hole; the +Z wall is solid.
  faces.push(...tagged(wallOpening(cx, -HALF_W, WALL_C), LAYER.ENVELOPE));
  faces.push(...tagged(wall(cx, HALF_W, 1, WALL_C), LAYER.ENVELOPE));

  // Paired rows of empty seats either side of the clear aisle, facing along
  // X. The entry bay (local x = 0) stays clear: the rows start 2.5 m out.
  const rows = [-7.5, -5, -2.5, 2.5, 5, 7.5];
  for (const lx of rows) {
    const col = lx < 0 ? SEAT_C : SEAT_C2;
    faces.push(...tagged(seat(cx, lx, -1, col), LAYER.FURNITURE));
    faces.push(...tagged(seat(cx, lx, 1, col), LAYER.FURNITURE));
  }

  // The night glass on both walls: night showing through until 28 s, then
  // darkening to black within 0.7 s as the coach reaches the next tunnel. The
  // -Z wall skips the entry bay (local x = 0), which stays a clear hole.
  const dark = smoothstep(28, 28.7, t);
  const nightCol = [NIGHT_C[0] * (1 - dark), NIGHT_C[1] * (1 - dark), NIGHT_C[2] * (1 - dark)];
  faces.push(...tagged(nightPanes(cx, HALF_W - 0.02, -1, nightCol, null), LAYER.PANES));
  faces.push(...tagged(nightPanes(cx, -HALF_W + 0.02, 1, nightCol, 0), LAYER.PANES));

  // Close the ends: a solid wall at each end, the door standing on the +X one.
  faces.push(...tagged(endWalls(cx, WALL_C), LAYER.ENVELOPE));

  // The end door at local x = 9.9, on the +X end wall.
  faces.push(...tagged(box([cx + 9.6, FLOOR, -0.55], [cx + 9.9, CEIL, 0.55], DOOR_C), LAYER.FURNITURE));

  // Clip against the portal plane so nothing is drawn before the coach clears
  // x = 0, and give every face its painter bias.
  const out = [];
  for (const f of faces) {
    const pts = clipX0(f.pts);
    if (pts) out.push({ ...f, pts, sortBias: inside ? BIAS[f.layer] : OUTSIDE_BIAS });
  }
  return out;
}