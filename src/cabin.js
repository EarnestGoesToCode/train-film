// The compartment: the inside of the selected first coach, in the same world
// as the train so the pass-through is only the camera moving. It lives in the
// coach centred on coachX(t); local x runs -10..+10 about that centre. The
// -Z wall's opening (built in train.js) is kept clear here so the lens can
// pass through. A furnished vintage sleeper saloon: upholstered seats, a dark
// aisle runner, framed windows, pooled amber light and a cold moonlight strobe
// from the truss gaps. No Node imports; browser-safe. No Math.random.

import { box } from './mesh.js';
import { coachX } from './timeline.js';
import { clipX0 } from './train.js';
import { roundedFace } from './rounded.js';
import { belongingsFaces } from './belongings.js';
import { clamp, smoothstep } from './mathutil.js';
import { mixColor } from './color.js';

const FLOOR = 33;
const CEIL = 35.85;
const HALF_W = 1.6;
const COACH_LEN = 20;
// The entry opening, identical to the one train.js cuts in the -Z wall, so the
// lens passes through a real hole: centred at local x = 0, BAY_Y high.
const BAY_W = 1.48;
const BAY_H = 1.28;
const BAY_Y = 34.4;

// The aisle runs along X down the middle; seats sit either side of it.
export const AISLE_HALF = 0.55; // half-width of the clear aisle
export const ROWS = Object.freeze([-7.5, -5, -2.5, 2.5, 5, 7.5]);
export const SEAT_TOP = 33.48; // cushion top height
const SEAT_Z = 1.0; // seat centre offset from the aisle centreline
const COVE_R = 0.35; // radius of the curved ceiling edges
const WALL_MID = 34.92; // wood below, cream above

// Materials. `warm` faces are lit warmly by the scene's shade wrapper,
// `emissive` faces glow, `night` faces give their colour straight.
const FLOOR_C = [62, 44, 32]; // rich dark wood
const FLOOR_LIT = [150, 106, 62]; // the warm pool light on the floor
const RUNNER_C = [48, 18, 18]; // the long narrow aisle runner
const GOLD_C = [214, 170, 86]; // two thin gold border lines
const WALL_WOOD = [122, 86, 54]; // warm wood lower wall
const WALL_CREAM = [224, 210, 184]; // cream upper panels
const CEIL_C = [228, 214, 186]; // cream ceiling
const COVE_C = [204, 190, 162]; // the curved ceiling edges
const SURROUND_C = [46, 36, 30]; // dark inset surrounds
const BRASS = [196, 152, 74]; // brass sill trim
const SEAT_C = [38, 104, 112]; // deep petrol teal
const SEAT_LIT = [130, 178, 172]; // the warm pool light on a seat
// The detailed -X back face: a darker outer frame with a lighter inset panel.
// The warm lamp multiplies blue down and the exposure ramp lifts red, so the
// panel base carries extra blue and green: rendered, it reads blue-green with
// blue and green each ~25 over red, and the frame ~20+ lumens under the panel.
const SEAT_FRAME_C = [26, 56, 84]; // the darker outer frame
const SEAT_PANEL_C = [38, 107, 182]; // the lighter inset panel
const SEAM_C = [22, 44, 62]; // the narrow seams between panel channels
const POCKET_C = [26, 40, 52]; // the stitched dark magazine pocket
const STITCH_C = [120, 132, 128]; // the pocket's stitch line
const PLINTH_C = [30, 24, 22]; // dark plinths
const WOOD_C = [116, 78, 46]; // wooden armrests
const IVORY = [238, 228, 206]; // antimacassars
const PIPING = [204, 156, 88]; // fine warm piping
const SHADOW_OUT = [40, 30, 24]; // soft grounding shadows under seats
const SHADOW_IN = [24, 18, 16];
const DOOR_C = [98, 46, 40]; // contrasting end door
const DOOR_INSET = [68, 30, 26]; // its inset panel
const DOOR_GLASS = [14, 20, 32]; // small dark door window
const DOOR_TRIM = [58, 40, 32]; // door trim
const LAMP_C = [255, 196, 110]; // amber lamp above the door
const CHANNEL_C = [128, 132, 140]; // metal light channels
const MOUNT_C = [58, 60, 68]; // the channel mounts
const TUBE_C = [255, 224, 170]; // the warm tubes
const RACK_C = [70, 54, 40]; // luggage racks
const NIGHT_C = [32, 48, 78]; // the clear cold blue night through the glass
const COLD_BAND = [96, 140, 210]; // the cold moonlight strobe tint

// Painter layers, drawn in this order when the lens is inside: the room
// envelope (walls, ceiling, floor, end caps), then the window glass, then the
// strip lights, then the seats and the door. Every face carries its layer and
// an optional bias in metres, so decorative parts sit on their hosts and the
// order never depends on the depth sort alone. Outside, the same relative
// biases are used, pushed far behind the train shell so the exterior stays in
// front: the order is consistent across the crossing.
const LAYER = { ENVELOPE: 1, PANES: 2, STRIPS: 3, FURNITURE: 4 };
const BIAS = { 1: 10, 2: 20, 3: 26, 4: 32 };
const OUTSIDE_BIAS = -1000;

// Stamps a layer (and bias) onto a group of faces. A face that already carries
// a layer or bias — a decorative part with its own offset — keeps it, so the
// decoration stays on its host.
function tagged(faces, layer, bias = 0) {
  for (const f of faces) {
    if (f.layer === undefined) f.layer = layer;
    if (f.bias === undefined) f.bias = bias;
  }
  return faces;
}

// Tints every face of a group by the cold strobe at its own centre x.
function strobeGroup(faces, t) {
  for (const f of faces) {
    let x = 0;
    for (const p of f.pts) x += p[0];
    f.colour = strobeTint(f.colour, x / f.pts.length, t);
  }
  return faces;
}

// --- the sway-independent set pieces ---

// The floor in segments whose centres land on the row centres, so the warm
// pooling over each row is sampled at its peak. The two end segments are cut
// short (0.625 m) to keep the 1.25 m run honest.
const FLOOR_EDGES = (() => {
  const e = [-10];
  for (let x = -9.375; x <= 9.375 + 1e-9; x += 1.25) e.push(x);
  e.push(10);
  return e;
})();

// The warm pooling over each row, the corners in shadow. lx is the local x of
// the sample point; returns a 0..1 amount of warm light.
function floorPool(lx) {
  let pool = 0;
  for (const r of ROWS) {
    const d = lx - r;
    const q = 1 - (d * d) / 2.25; // the bump dies out at 1.5 m
    if (q > 0) pool += q * q;
  }
  const corner = smoothstep(7.0, 9.9, Math.abs(lx));
  return clamp(0.3 + 0.5 * pool - 0.38 * corner, 0.04, 0.95);
}

// The floor: one quad per segment, facing up, coloured by the pool.
function floorFaces(cx) {
  const faces = [];
  for (let i = 0; i < FLOOR_EDGES.length - 1; i++) {
    const x0 = cx + FLOOR_EDGES[i];
    const x1 = cx + FLOOR_EDGES[i + 1];
    const lx = (FLOOR_EDGES[i] + FLOOR_EDGES[i + 1]) / 2;
    const colour = mixColor(FLOOR_C, FLOOR_LIT, floorPool(lx));
    faces.push({
      pts: [[x0, FLOOR, -HALF_W], [x0, FLOOR, HALF_W], [x1, FLOOR, HALF_W], [x1, FLOOR, -HALF_W]],
      colour,
      warm: true,
    });
  }
  return faces;
}

// The aisle runner and its two thin gold border lines, on the floor.
function runnerFaces(cx) {
  const x0 = cx - COACH_LEN / 2;
  const x1 = cx + COACH_LEN / 2;
  const y = FLOOR + 0.015;
  const faces = [
    {
      pts: [[x0, y, -AISLE_HALF], [x0, y, AISLE_HALF], [x1, y, AISLE_HALF], [x1, y, -AISLE_HALF]],
      colour: RUNNER_C,
      warm: true,
    },
  ];
  for (const s of [-1, 1]) {
    const z = s * (AISLE_HALF + 0.035);
    faces.push({
      pts: [[x0, y + 0.006, z - 0.018], [x0, y + 0.006, z + 0.018], [x1, y + 0.006, z + 0.018], [x1, y + 0.006, z - 0.018]],
      colour: GOLD_C,
      warm: true,
    });
  }
  return faces;
}

// A wall band: a run of quads at a fixed z, from ya to yb, facing `dir`
// (-1 for the -Z wall's inner face, +1 for the +Z wall's), split into segments
// of at most `seg` metres.
function wallRun(xa, xb, z, dir, ya, yb, colour, seg = 2.5) {
  const faces = [];
  const n = Math.max(1, Math.ceil((xb - xa) / seg));
  const w = (xb - xa) / n;
  for (let i = 0; i < n; i++) {
    const x0 = xa + i * w;
    const x1 = x0 + w;
    const pts =
      dir < 0
        ? [[x0, ya, z], [x1, ya, z], [x1, yb, z], [x0, yb, z]]
        : [[x1, ya, z], [x0, ya, z], [x0, yb, z], [x1, yb, z]];
    faces.push({ pts, colour, warm: true });
  }
  return faces;
}

// The side walls: warm wood below, cream above. On the -Z wall both bands are
// cut around the entry opening so the lens passes through a real hole.
function wallFaces(cx) {
  const x0 = cx - COACH_LEN / 2;
  const x1 = cx + COACH_LEN / 2;
  const ox0 = cx - BAY_W / 2;
  const ox1 = cx + BAY_W / 2;
  const oy0 = BAY_Y - BAY_H / 2;
  const oy1 = BAY_Y + BAY_H / 2;
  const faces = [];
  // The -Z wall, around the bay.
  faces.push(...wallRun(x0, ox0, -HALF_W, -1, FLOOR, WALL_MID, WALL_WOOD));
  faces.push(...wallRun(ox1, x1, -HALF_W, -1, FLOOR, WALL_MID, WALL_WOOD));
  faces.push(...wallRun(ox0, ox1, -HALF_W, -1, FLOOR, oy0, WALL_WOOD, 1.48));
  faces.push(...wallRun(x0, ox0, -HALF_W, -1, WALL_MID, CEIL, WALL_CREAM));
  faces.push(...wallRun(ox1, x1, -HALF_W, -1, WALL_MID, CEIL, WALL_CREAM));
  faces.push(...wallRun(ox0, ox1, -HALF_W, -1, oy1, CEIL, WALL_CREAM, 1.48));
  // The +Z wall, solid.
  faces.push(...wallRun(x0, x1, HALF_W, 1, FLOOR, WALL_MID, WALL_WOOD));
  faces.push(...wallRun(x0, x1, HALF_W, 1, WALL_MID, CEIL, WALL_CREAM));
  return faces;
}

// The two end walls, wood below and cream above, each facing into the cabin.
function endWalls(cx) {
  const x0 = cx - COACH_LEN / 2;
  const x1 = cx + COACH_LEN / 2;
  const q = (pts, colour) => ({ pts, colour, warm: true });
  return [
    q([[x0, FLOOR, -HALF_W], [x0, WALL_MID, -HALF_W], [x0, WALL_MID, HALF_W], [x0, FLOOR, HALF_W]], WALL_WOOD),
    q([[x0, WALL_MID, -HALF_W], [x0, CEIL, -HALF_W], [x0, CEIL, HALF_W], [x0, WALL_MID, HALF_W]], WALL_CREAM),
    q([[x1, FLOOR, HALF_W], [x1, WALL_MID, HALF_W], [x1, WALL_MID, -HALF_W], [x1, FLOOR, -HALF_W]], WALL_WOOD),
    q([[x1, WALL_MID, HALF_W], [x1, CEIL, HALF_W], [x1, CEIL, -HALF_W], [x1, WALL_MID, -HALF_W]], WALL_CREAM),
  ];
}

// The ceiling: a flat slab between the curved edges, then the coves where the
// ceiling meets the walls (quarter rounds of COVE_R, four facets each).
function ceilingFaces(cx) {
  const x0 = cx - COACH_LEN / 2;
  const x1 = cx + COACH_LEN / 2;
  const faces = [];
  const zi = HALF_W - COVE_R;
  const seg = 5;
  for (let i = 0; i < 4; i++) {
    const xa = x0 + i * seg;
    const xb = xa + seg;
    faces.push({
      pts: [[xa, CEIL, -zi], [xb, CEIL, -zi], [xb, CEIL, zi], [xa, CEIL, zi]],
      colour: CEIL_C,
      warm: true,
    });
  }
  for (const s of [-1, 1]) {
    for (let j = 0; j < 4; j++) {
      const a0 = (Math.PI / 2) * (j / 4);
      const a1 = (Math.PI / 2) * ((j + 1) / 4);
      const z0 = s * (zi + COVE_R * Math.sin(a0));
      const z1 = s * (zi + COVE_R * Math.sin(a1));
      const y0 = CEIL - COVE_R * (1 - Math.cos(a0));
      const y1 = CEIL - COVE_R * (1 - Math.cos(a1));
      // Wound so the facet faces down and towards the aisle.
      const pts =
        s > 0
          ? [[x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]]
          : [[x0, y0, z0], [x0, y1, z1], [x1, y1, z1], [x1, y0, z0]];
      faces.push({ pts, colour: COVE_C, warm: true });
    }
  }
  return faces;
}

// The luggage racks: a shelf and a front lip above the windows on each wall,
// with three brackets tying the shelf back to the wall.
function rackFaces(cx) {
  const faces = [];
  for (const s of [-1, 1]) {
    const zb = s * (HALF_W - 0.02);
    const zf = s * 1.3;
    const zA = Math.max(zb, zf);
    const zB = Math.min(zb, zf);
    const y = 35.15;
    // The shelf, facing down: the lens is below it, so its underside is what
    // the aisle reads.
    faces.push({
      pts: [[cx - 9, y, zB], [cx + 9, y, zB], [cx + 9, y, zA], [cx - 9, y, zA]],
      colour: RACK_C,
      warm: true,
    });
    // The front lip, facing the aisle.
    faces.push({
      pts:
        s > 0
          ? [[cx - 9, y - 0.1, zf], [cx - 9, y, zf], [cx + 9, y, zf], [cx + 9, y - 0.1, zf]]
          : [[cx - 9, y - 0.1, zf], [cx + 9, y - 0.1, zf], [cx + 9, y, zf], [cx - 9, y, zf]],
      colour: [52, 40, 30],
      warm: true,
    });
    // The brackets, facing the aisle.
    for (const bx of [-6, 0, 6]) {
      const x = cx + bx;
      faces.push({
        pts:
          s > 0
            ? [[x - 0.03, y - 0.2, s * 1.44], [x - 0.03, y, s * 1.44], [x + 0.03, y, s * 1.44], [x + 0.03, y - 0.2, s * 1.44]]
            : [[x - 0.03, y - 0.2, s * 1.44], [x + 0.03, y - 0.2, s * 1.44], [x + 0.03, y, s * 1.44], [x - 0.03, y, s * 1.44]],
        colour: MOUNT_C,
        warm: true,
      });
    }
  }
  return faces;
}

// --- the windows ---

// The night glass on a wall at `z`: nine panes facing `dir` (into the cabin),
// each `skip` may hide one pane (the entry opening). The colour is passed in so
// the panes can darken to black as the coach reaches the next tunnel.
function nightPanes(cx, z, dir, colour, skip) {
  const faces = [];
  for (let k = -4; k <= 4; k++) {
    const lx = k * 2;
    if (lx === skip) continue;
    const x0 = cx + lx - 0.62;
    const x1 = cx + lx + 0.62;
    const pts =
      dir < 0
        ? [[x1, 33.9, z], [x0, 33.9, z], [x0, 34.9, z], [x1, 34.9, z]]
        : [[x0, 33.9, z], [x1, 33.9, z], [x1, 34.9, z], [x0, 34.9, z]];
    faces.push({ pts, colour, night: true });
  }
  return faces;
}

// The dark inset surround of one window: a single quad a shade larger than
// the pane, between the wall and the pane, so the pane reads as an inset.
function surrounds(cx, z, dir, skip) {
  const faces = [];
  for (let k = -4; k <= 4; k++) {
    const lx = k * 2;
    if (lx === skip) continue;
    const x0 = cx + lx - 0.7;
    const x1 = cx + lx + 0.7;
    const pts =
      dir < 0
        ? [[x1, 33.8, z], [x0, 33.8, z], [x0, 35.0, z], [x1, 35.0, z]]
        : [[x0, 33.8, z], [x1, 33.8, z], [x1, 35.0, z], [x0, 35.0, z]];
    faces.push({ pts, colour: SURROUND_C, warm: true });
  }
  return faces;
}

// The brass sill trim of one window: a thin strip across the pane's bottom
// edge, a shade in front of the glass.
function sillTrim(cx, z, dir, skip) {
  const faces = [];
  for (let k = -4; k <= 4; k++) {
    const lx = k * 2;
    if (lx === skip) continue;
    const x0 = cx + lx - 0.68;
    const x1 = cx + lx + 0.68;
    const pts =
      dir < 0
        ? [[x1, 33.83, z], [x0, 33.83, z], [x0, 33.95, z], [x1, 33.95, z]]
        : [[x0, 33.83, z], [x1, 33.83, z], [x1, 33.95, z], [x0, 33.95, z]];
    faces.push({ pts, colour: BRASS, warm: true });
  }
  return faces;
}

// --- the ceiling light rig ---

// The gentle irregular overall flicker and the dim tube's fast buzz, as the
// brightness multipliers of the two tubes. Exported for the tests.
const TAU = Math.PI * 2;
export function stripFlicker(t) {
  // The overall flicker: three incommensurate sines, together about +-3.8%.
  const main =
    1 +
    0.018 * Math.sin(TAU * 0.9 * t + 0.7) +
    0.012 * Math.sin(TAU * 3.1 * t + 2.1) +
    0.008 * Math.sin(TAU * 5.7 * t + 4.0);
  // The dim tube's buzz: rapid and low-amplitude, about +-6%.
  const buzz =
    1 + 0.04 * Math.sin(TAU * 11.3 * t) + 0.02 * Math.sin(TAU * 17.9 * t + 1.3);
  return { main, dim: 0.84 * buzz * main };
}

// The two segmented ceiling strips: metal channels with regularly spaced
// mounts, and four tube sections each. The -Z tube runs dimmer and carries the
// buzz flicker; the whole rig has the gentle irregular flicker.
function lightRig(cx, t) {
  const faces = [];
  const { main, dim } = stripFlicker(t);
  const sect = (18 - 3 * 0.07) / 4; // four sections with 0.07 m gaps
  for (const s of [-1, 1]) {
    const z = s * 0.8;
    const flick = s < 0 ? dim : main;
    const tube = [TUBE_C[0] * flick, TUBE_C[1] * flick, TUBE_C[2] * flick];
    // The channel lips flanking the tube.
    for (const lz of [-0.105, 0.105]) {
      faces.push({
        pts: [[cx - 9, CEIL - 0.04, z + lz - 0.03], [cx + 9, CEIL - 0.04, z + lz - 0.03], [cx + 9, CEIL - 0.04, z + lz + 0.03], [cx - 9, CEIL - 0.04, z + lz + 0.03]],
        colour: CHANNEL_C,
        warm: true,
        layer: LAYER.STRIPS,
        bias: -2,
      });
    }
    // The tube sections, emissive.
    for (let k = 0; k < 4; k++) {
      const x0 = cx - 9 + k * (sect + 0.07);
      const x1 = x0 + sect;
      faces.push({
        pts: [[x0, CEIL - 0.07, z - 0.075], [x1, CEIL - 0.07, z - 0.075], [x1, CEIL - 0.07, z + 0.075], [x0, CEIL - 0.07, z + 0.075]],
        colour: tube,
        emissive: true,
        layer: LAYER.STRIPS,
      });
    }
    // The mounts, every 3 m, dark bars across the channel.
    for (let k = 0; k <= 6; k++) {
      const x = cx - 9 + 3 * k;
      faces.push({
        pts: [[x - 0.045, CEIL - 0.115, z - 0.13], [x + 0.045, CEIL - 0.115, z - 0.13], [x + 0.045, CEIL - 0.115, z + 0.13], [x - 0.045, CEIL - 0.115, z + 0.13]],
        colour: MOUNT_C,
        warm: true,
        layer: LAYER.STRIPS,
        bias: 2,
      });
    }
  }
  return faces;
}

// --- the strobe from the truss gaps ---

// The cold moonlight strobe: the amplitude gates on while the train runs under
// the trusses and is exactly zero from 28 s, when the outside light is gone.
// Exported for the tests.
export function strobeAt(t) {
  return smoothstep(22.5, 24, t) * (1 - smoothstep(27.2, 28, t));
}

// The world pattern: a smooth band at every truss bay (12 m), centred on the
// gap between the uprights. Exported for the tests.
export function strobeBandAt(x) {
  const u = ((x % 12) + 12) % 12;
  return smoothstep(3.2, 4.6, u) * (1 - smoothstep(7.4, 8.8, u));
}

// The cold tint of one surface at its world x: mixed towards the cold band by
// the band's strength. Returns the colour unchanged when the strobe is off.
function strobeTint(colour, centreX, t) {
  const amt = 0.3 * strobeAt(t) * strobeBandAt(centreX);
  return amt > 0.004 ? mixColor(colour, COLD_BAND, amt) : colour;
}

// --- the seats ---

// A bevelled cap: a box whose top rectangle is inset from the bottom one on
// all four sides, so the headrest reads rounded. 5 faces, wound outward.
function capBevel(x0, x1, y0, y1, zc, hz, colour) {
  const dx = 0.04;
  const dy = 0.08;
  const tx0 = x0 + dx;
  const tx1 = x1 - dx;
  const tz0 = zc - hz + dy;
  const tz1 = zc + hz - dy;
  return [
    { pts: [[x1, y0, zc + hz], [x1, y0, zc - hz], [tx1, y1, tz0], [tx1, y1, tz1]], colour }, // +x
    { pts: [[x0, y0, zc - hz], [x0, y0, zc + hz], [tx0, y1, tz1], [tx0, y1, tz0]], colour }, // -x
    { pts: [[x0, y0, zc + hz], [x1, y0, zc + hz], [tx1, y1, tz1], [tx0, y1, tz0]], colour }, // +z
    { pts: [[x1, y0, zc - hz], [x0, y0, zc - hz], [tx0, y1, tz0], [tx1, y1, tz1]], colour }, // -z
    { pts: [[tx0, y1, tz1], [tx1, y1, tz1], [tx1, y1, tz0], [tx0, y1, tz0]], colour }, // +y
  ];
}

// One seat: a dark plinth, a petrol teal cushion with fine warm piping, a
// back, a bevelled headrest with an ivory antimacasars, wooden armrests, and
// a soft grounding shadow on the floor. `side` is -1 (the -Z side) or +1; the
// seat faces along +X. `lx` is the row's local x, `t` the time (the cold
// strobe tints the seat and its parts).
function seat(cx, lx, side, t) {
  const x = cx + lx;
  const zc = side * SEAT_Z;
  // The seat reads the warm pooling of its row and the cold strobe.
  const strobed = (colour) =>
    strobeTint(mixColor(colour, SEAT_LIT, 0.45 * floorPool(lx)), x, t);
  const faces = [];
  // The dark plinth: strobe only, it stays dark. Its aisle-side edge is inset
  // to 0.62 m, clear of the gold border lines at 0.585 +- 0.018, so the aisle
  // edges stay visible past every seat (the pedestal recesses from the cushion).
  const pz0 = zc - side * 0.38;
  const pz1 = zc + side * 0.42;
  faces.push(...box([x - 0.24, FLOOR, Math.min(pz0, pz1)], [x + 0.24, FLOOR + 0.26, Math.max(pz0, pz1)], strobeTint(PLINTH_C, x, t)));
  // The cushion, top at SEAT_TOP.
  faces.push(...box([x - 0.28, FLOOR + 0.26, zc - 0.44], [x + 0.28, SEAT_TOP, zc + 0.44], strobed(SEAT_C)));
  // The back, outboard side, facing along X. Its -X face is the darker outer
  // frame the inset panel, seams, pocket and grab bar are detailed on below.
  faces.push(...box([x - 0.48, SEAT_TOP, zc - 0.44], [x - 0.28, 34.42, zc + 0.44], strobeTint(SEAT_FRAME_C, x, t)));
  // The headrest: a soft rounded slab facing the lens, with the ivory cover
  // over its top. The rounded front replaces the old square cap and cloth
  // cards; its bevel highlight reads as tailored piping along the edge.
  faces.push(...box([x - 0.5, 34.42, zc - 0.4], [x - 0.24, 34.64, zc + 0.4], strobed(SEAT_C)));
  faces.push(roundedFace({
    x: x - 0.506, cy: 34.53, cz: zc, hy: 0.11, hz: 0.4, r: 0.09,
    colour: strobed(SEAT_C), warm: true, layer: LAYER.FURNITURE, bias: 2,
  }));
  faces.push({
    pts: [[x - 0.45, 34.645, zc + 0.3], [x - 0.29, 34.645, zc + 0.3], [x - 0.29, 34.645, zc - 0.3], [x - 0.45, 34.645, zc - 0.3]],
    colour: IVORY,
    warm: true,
  });
  faces.push(roundedFace({
    x: x - 0.508, cy: 34.53, cz: zc, hy: 0.09, hz: 0.3, r: 0.035,
    colour: IVORY, warm: true, layer: LAYER.FURNITURE, bias: 3,
  }));
  // The fine warm piping along the cushion's aisle-side edge.
  const pz = zc - side * 0.425;
  faces.push({
    pts: [[x - 0.28, SEAT_TOP + 0.005, pz + 0.018], [x + 0.28, SEAT_TOP + 0.005, pz + 0.018], [x + 0.28, SEAT_TOP + 0.005, pz - 0.018], [x - 0.28, SEAT_TOP + 0.005, pz - 0.018]],
    colour: PIPING,
    warm: true,
  });
  // The wooden armrests: a slab and a front support at each side.
  for (const az of [-0.5, 0.5]) {
    const z = zc + az;
    faces.push({
      pts: [[x - 0.38, 33.84, z + 0.035], [x + 0.16, 33.84, z + 0.035], [x + 0.16, 33.84, z - 0.035], [x - 0.38, 33.84, z - 0.035]],
      colour: WOOD_C,
      warm: true,
    });
    faces.push({
      pts: [[x + 0.14, FLOOR + 0.48, z - 0.025], [x + 0.14, 33.84, z - 0.025], [x + 0.14, 33.84, z + 0.025], [x + 0.14, FLOOR + 0.48, z + 0.025]],
      colour: WOOD_C,
      warm: true,
    });
  }
  // The -X back face detail, a shade in front of the back so it paints over the
  // frame: the rounded inset panel whose bevel highlight reads as piping and
  // whose dark edge is the seam, four narrow channel seams, the rounded
  // magazine pocket with its stitch line, and the rounded brass grab bar on two
  // end mounts with a narrow dark shadow underneath. Wound so every shape
  // faces -X, towards the lens.
  const xb = x - 0.486;
  const detail = (ya, yb, za, zb, colour, bias = 2) =>
    faces.push({
      pts: [[xb, ya, za], [xb, ya, zb], [xb, yb, zb], [xb, yb, za]],
      colour: strobeTint(colour, x, t),
      warm: true,
      layer: LAYER.FURNITURE,
      bias,
    });
  // The lighter inset panel, rounded, with its bevelled piping and dark seam.
  faces.push(roundedFace({
    x: xb, cy: 33.92, cz: zc, hy: 0.32, hz: 0.35, r: 0.075,
    colour: strobeTint(SEAT_PANEL_C, x, t), warm: true, layer: LAYER.FURNITURE, bias: 2,
  }));
  // Four narrow seams dividing the panel into five channels.
  for (const sz of [-0.21, -0.07, 0.07, 0.21]) {
    detail(33.62, 34.22, zc + sz - 0.006, zc + sz + 0.006, SEAM_C);
  }
  // The stitched dark magazine pocket at the foot of the back, and its thread.
  faces.push(roundedFace({
    x: xb, cy: 33.65, cz: zc, hy: 0.15, hz: 0.28, r: 0.05,
    colour: strobeTint(POCKET_C, x, t), warm: true, layer: LAYER.FURNITURE, bias: 2,
  }));
  detail(33.805, 33.82, zc - 0.26, zc + 0.26, STITCH_C, 3);
  // The brass grab bar across the top, on two rounded end mounts, with a narrow
  // dark shadow underneath the bar.
  faces.push(roundedFace({
    x: xb, cy: 34.3, cz: zc - 0.35, hy: 0.05, hz: 0.02, r: 0.015,
    colour: strobeTint(MOUNT_C, x, t), warm: true, layer: LAYER.FURNITURE, bias: 2,
  }));
  faces.push(roundedFace({
    x: xb, cy: 34.3, cz: zc + 0.35, hy: 0.05, hz: 0.02, r: 0.015,
    colour: strobeTint(MOUNT_C, x, t), warm: true, layer: LAYER.FURNITURE, bias: 2,
  }));
  faces.push(roundedFace({
    x: xb, cy: 34.3, cz: zc, hy: 0.03, hz: 0.35, r: 0.028, w: 0.02,
    colour: strobeTint(BRASS, x, t), warm: true, layer: LAYER.FURNITURE, bias: 3,
  }));
  faces.push(roundedFace({
    x: xb, cy: 34.262, cz: zc, hy: 0.006, hz: 0.34, r: 0.006, bevel: false,
    colour: strobeTint(SEAM_C, x, t), warm: true, layer: LAYER.FURNITURE, bias: 2,
  }));
  return faces;
}

// The soft grounding shadow under one seat: two nested quads on the floor,
// drawn before the seat so the seat sits on its shadow. The aisle-side edge is
// pulled back to 0.62 m from the centreline, clear of the gold border lines at
// 0.585 +- 0.018, so the aisle edges stay visible past every seat.
function seatShadow(cx, lx, side) {
  const x = cx + lx;
  const zc = side * SEAT_Z;
  const y0 = FLOOR + 0.012;
  const y1 = FLOOR + 0.018;
  const q = (xa, xb, za, zb, y, colour) => ({
    pts: [[xa, y, zb], [xb, y, zb], [xb, y, za], [xa, y, za]],
    colour,
    warm: true,
    layer: LAYER.FURNITURE,
    bias: -2,
  });
  const e0 = zc - side * 0.38; // the aisle-side edge, clear of the gold lines
  const e1 = zc + side * 0.58; // the outboard edge
  return [
    q(x - 0.62, x + 0.62, Math.min(e0, e1), Math.max(e0, e1), y0, SHADOW_OUT),
    q(x - 0.42, x + 0.42, zc - 0.38, zc + 0.38, y1, SHADOW_IN),
  ];
}

// --- the end door ---

// The contrasting end door on the +X wall: an inset panel, a small dark
// window, a brass handle, dark trim and an amber lamp above.
function doorFaces(cx, t) {
  const x1 = cx + COACH_LEN / 2;
  const xf = x1 - 0.06; // the door face, a shade into the cabin
  const strobed = (colour) => strobeTint(colour, x1, t);
  const faces = [];
  // The door slab, facing -X into the cabin.
  faces.push({
    pts: [[xf, FLOOR, 0.62], [xf, 35.1, 0.62], [xf, 35.1, -0.62], [xf, FLOOR, -0.62]],
    colour: strobed(DOOR_C),
    warm: true,
    layer: LAYER.FURNITURE,
  });
  // The inset panel.
  faces.push({
    pts: [[xf - 0.015, 33.35, 0.44], [xf - 0.015, 34.75, 0.44], [xf - 0.015, 34.75, -0.44], [xf - 0.015, 33.35, -0.44]],
    colour: DOOR_INSET,
    warm: true,
    layer: LAYER.FURNITURE,
    bias: 2,
  });
  // The small dark door window.
  faces.push({
    pts: [[xf - 0.025, 34.3, 0.2], [xf - 0.025, 34.7, 0.2], [xf - 0.025, 34.7, -0.2], [xf - 0.025, 34.3, -0.2]],
    colour: DOOR_GLASS,
    layer: LAYER.FURNITURE,
    bias: 3,
  });
  // The brass handle.
  faces.push({
    pts: [[xf - 0.035, 33.88, 0.42], [xf - 0.035, 34.12, 0.42], [xf - 0.035, 34.12, 0.34], [xf - 0.035, 33.88, 0.34]],
    colour: BRASS,
    warm: true,
    layer: LAYER.FURNITURE,
    bias: 3,
  });
  // The trim: two stiles and a head.
  for (const s of [-1, 1]) {
    const z = s * 0.68;
    faces.push({
      pts: [[xf + 0.01, FLOOR, z + 0.05], [xf + 0.01, 35.16, z + 0.05], [xf + 0.01, 35.16, z - 0.05], [xf + 0.01, FLOOR, z - 0.05]],
      colour: DOOR_TRIM,
      warm: true,
      layer: LAYER.FURNITURE,
      bias: 1,
    });
  }
  faces.push({
    pts: [[xf + 0.01, 35.1, 0.73], [xf + 0.01, 35.16, 0.73], [xf + 0.01, 35.16, -0.73], [xf + 0.01, 35.1, -0.73]],
    colour: DOOR_TRIM,
    warm: true,
    layer: LAYER.FURNITURE,
    bias: 1,
  });
  // The amber lamp above the door.
  faces.push({
    pts: [[xf - 0.02, 35.28, 0.16], [xf - 0.02, 35.52, 0.16], [xf - 0.02, 35.52, -0.16], [xf - 0.02, 35.28, -0.16]],
    colour: LAMP_C,
    emissive: true,
    layer: LAYER.FURNITURE,
    bias: 1,
  });
  return faces;
}

// The compartment faces at time t. The whole set is clipped at the portal
// plane x = 0, so the cabin is drawn only once the coach has emerged. `inside`
// says the lens is in the compartment: the layers are then drawn in order, in
// front of the shell; outside, the same relative biases are pushed behind the
// train shell so the exterior stays in front and no interior is drawn over the
// outer walls.
export function cabinFaces(t, inside = false) {
  const cx = coachX(t);
  const faces = [];

  faces.push(...tagged(floorFaces(cx), LAYER.ENVELOPE));
  faces.push(...tagged(runnerFaces(cx), LAYER.ENVELOPE, 6));
  faces.push(...tagged(ceilingFaces(cx), LAYER.ENVELOPE));
  // The walls and end caps read the cold strobe while the trusses pass.
  faces.push(...tagged(strobeGroup(wallFaces(cx), t), LAYER.ENVELOPE));
  faces.push(...tagged(strobeGroup(endWalls(cx), t), LAYER.ENVELOPE));
  faces.push(...tagged(rackFaces(cx), LAYER.FURNITURE));

  // The night glass on both walls: clear cold blue until the coach reaches the
  // next tunnel, then darkening to black within 0.7 s from 28 s. The -Z wall
  // skips the entry bay (local x = 0), which stays a clear hole.
  const dark = smoothstep(28, 28.7, t);
  const nightCol = [NIGHT_C[0] * (1 - dark), NIGHT_C[1] * (1 - dark), NIGHT_C[2] * (1 - dark)];
  const zOut = HALF_W - 0.02;
  faces.push(...tagged(nightPanes(cx, zOut, -1, nightCol, null), LAYER.PANES));
  faces.push(...tagged(nightPanes(cx, -zOut, 1, nightCol, 0), LAYER.PANES));
  // The dark inset surrounds sit between the wall and the pane, and the brass
  // sills a shade in front of the glass.
  faces.push(...tagged(surrounds(cx, HALF_W - 0.012, -1, null), LAYER.PANES, -6));
  faces.push(...tagged(surrounds(cx, -HALF_W + 0.012, 1, 0), LAYER.PANES, -6));
  faces.push(...tagged(sillTrim(cx, HALF_W - 0.028, -1, null), LAYER.PANES, 4));
  faces.push(...tagged(sillTrim(cx, -HALF_W + 0.028, 1, 0), LAYER.PANES, 4));

  // The ceiling light rig.
  faces.push(...tagged(lightRig(cx, t), LAYER.STRIPS));

  // Paired rows of empty seats either side of the clear aisle; the entry bay
  // (local x = 0) stays clear. Each seat reads with the cold strobe while the
  // train still runs under the trusses.
  for (const lx of ROWS) {
    for (const side of [-1, 1]) {
      faces.push(...tagged(seatShadow(cx, lx, side), LAYER.FURNITURE, -2));
      faces.push(...tagged(seat(cx, lx, side, t), LAYER.FURNITURE));
    }
  }

  // The end door at the +X wall.
  faces.push(...tagged(doorFaces(cx, t), LAYER.FURNITURE));

  // The unattended belongings: rails and hand straps, the coat, the table and
  // cup, the newspaper and the wet patch by the door. Built only once the
  // coach has cleared the portal plane — while the coach is still in the first
  // tunnel every face would be clipped away at x = 0, so there is nothing to
  // build. Each face carries its own layer and relative bias, so the details
  // stay on their hosts.
  if (cx + COACH_LEN / 2 > 0) {
    faces.push(...tagged(belongingsFaces(cx, t), LAYER.FURNITURE));
  }

  // Clip against the portal plane so nothing is drawn before the coach clears
  // x = 0, and give every face its painter bias: the same relative biases
  // inside and outside, behind the shell outside.
  const base = inside ? 0 : OUTSIDE_BIAS;
  const out = [];
  for (const f of faces) {
    const pts = clipX0(f.pts);
    if (pts) {
      const g = { ...f, pts, sortBias: base + BIAS[f.layer] + (f.bias || 0) };
      // A portal cut changes the point count, so per-point normals no longer
      // line up with the vertices; drop them rather than shade with stale ones.
      if (pts.length !== f.pts.length) delete g.normals;
      out.push(g);
    }
  }
  return out;
}