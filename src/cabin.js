// The compartment: the inside of the selected first coach, in the same world
// as the train so the pass-through is only the camera moving. It lives in the
// coach centred on coachX(t); local x runs -10..+10 about that centre. The
// -Z wall's opening (built in train.js) is kept clear here so the lens can
// pass through. No Node imports; browser-safe. No Math.random.

import { box } from './mesh.js';
import { coachX } from './timeline.js';

const FLOOR = 33;
const CEIL = 35.85;
const HALF_W = 1.6;
const COACH_LEN = 20;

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

// The compartment faces at time t.
export function cabinFaces(t) {
  const cx = coachX(t);
  const faces = [];

  // Continuous floor and warm ceiling, split for painter order.
  faces.push(...slab(cx, FLOOR, -HALF_W, HALF_W, 1, FLOOR_C, { warm: true }));
  faces.push(...slab(cx, CEIL, -HALF_W, HALF_W, -1, CEIL_C, { warm: true }));

  // Warm strip lights down the ceiling, either side of the aisle.
  for (const s of [-1, 1]) {
    const z = s * 0.8;
    faces.push({
      pts: [[cx - 9, CEIL - 0.06, z - 0.09], [cx + 9, CEIL - 0.06, z - 0.09], [cx + 9, CEIL - 0.06, z + 0.09], [cx - 9, CEIL - 0.06, z + 0.09]],
      colour: STRIP_C,
      emissive: true,
    });
  }

  // Side walls (inner faces). The -Z wall keeps the entry bay clear.
  faces.push(...wall(cx, -HALF_W, -1, WALL_C));
  faces.push(...wall(cx, HALF_W, 1, WALL_C));

  // Paired rows of empty seats either side of the clear aisle, facing along
  // X. The entry bay (local x = 0) stays clear: the rows start 2.5 m out.
  const rows = [-7.5, -5, -2.5, 2.5, 5, 7.5];
  for (const lx of rows) {
    const col = lx < 0 ? SEAT_C : SEAT_C2;
    faces.push(...seat(cx, lx, -1, col));
    faces.push(...seat(cx, lx, 1, col));
  }

  // The far glass: night showing through the +Z wall's windows, darkened to
  // black by the scene once the coach reaches the next tunnel.
  for (let k = -4; k <= 4; k++) {
    const lx = k * 2;
    const x0 = cx + lx - 0.62;
    const x1 = cx + lx + 0.62;
    faces.push({
      pts: [[x1, 33.9, HALF_W - 0.02], [x0, 33.9, HALF_W - 0.02], [x0, 34.9, HALF_W - 0.02], [x1, 34.9, HALF_W - 0.02]],
      colour: NIGHT_C,
      night: true,
    });
  }

  // End door at local x = 9.9, on the +X end wall.
  faces.push(...box([cx + 9.6, FLOOR, -0.55], [cx + 9.9, CEIL, 0.55], DOOR_C));

  return faces;
}