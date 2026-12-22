// The train: a locomotive and four coaches, drawn as mesh faces in world
// metres. The rail runs along +X at y = 32, z = 0; the train is 3.2 m wide
// (z from -1.6 to +1.6). The engine nose is at noseX(t) and the selected
// first coach is centred at coachX(t); both come from timeline.js so the
// train, the cabin and the camera all share one world.
//
// The -Z (near) wall of every coach and of the engine is split by bay into
// short segments, so the painter's sort can never let a long adjacent face
// paint over a nearer window; the window frames, gaskets, beads, glints and
// sills carry small sort biases that put them in front of their own backing.
// Every face is tagged `exterior`, so the scene shades the whole train with
// the one cold enamel shade, selected coach included.
//
// The train is clipped at the portal plane x = 0: before the nose reaches it
// (t < 6) nothing of the train is visible, and after that only the part that
// has come out is drawn. No Node imports; browser-safe. No Math.random.

import { box } from './mesh.js';
import { noseX, coachX } from './timeline.js';
import { hash2 } from './color.js';
import { wallBands, bandedWall, enamelSurface, steelSurface } from './enamel.js';

// --- the one set of numbers (unchanged: timeline, bays, dimensions) ---
const HALF_W = 1.6; // half the 3.2 m width
const FLOOR = 33; // interior floor
const CEIL = 35.85; // interior ceiling
const COACH_LEN = 20;
const PITCH = 21;
const N_COACHES = 4;
const BAY_PITCH = 2; // nine bays at 2 m pitch, centred on local x = 0
const BAY_W = 1.48; // clear width of the opening / bay
const BAY_H = 1.28; // clear height
const BAY_Y = 34.4; // centre height of the bays and the opening

// --- materials: midnight blue enamel, snow roof, brass and gasket ---
const BODY = [31, 54, 79]; // midnight blue enamel
const ROOF = [186, 196, 212]; // snowy roof
const SNOW = [214, 226, 244]; // snow bevel on the roof shoulder
const SILL = [22, 26, 36]; // dark sill
const BOGEY = [30, 32, 40]; // wheel bogies
const AMBER = [255, 178, 70]; // lit window bays (emissive)
const AMBER_TOP = [222, 148, 60]; // gradient-like lighting, top of a bay
const AMBER_BOT = [243, 172, 72]; // gradient-like lighting, bottom of a bay
const SHADE_TOP = [96, 62, 34]; // inner shade at the top of a bay
const DIV_C = [72, 48, 28]; // narrow vertical divider
const SIL_A = [64, 42, 26]; // curtain / seat-back silhouette A
const SIL_B = [88, 60, 34]; // curtain / seat-back silhouette B
const GASKET = [14, 16, 24]; // stepped dark gasket, outer step
const GASKET2 = [28, 32, 44]; // stepped dark gasket, inner step
const FRAME = [92, 102, 122]; // metal outer frame
const BRASS = [196, 152, 74]; // narrow brass inner bead
const GLINT = [168, 208, 240]; // icy blue top glint
const CREAM = [232, 222, 196]; // cream pinstripe / lightning stripe
const GOLD = [208, 166, 84]; // gold pinstripe
const SEAM = [18, 26, 44]; // inset panel seam
const CONNECT_A = [13, 15, 21]; // concertina connector, dark pleat
const CONNECT_B = [27, 30, 40]; // concertina connector, lit pleat
const COUPLER = [22, 24, 32]; // coupler bar bridging the engine gap
const FLANGE = [20, 22, 28]; // wheel flange disc
const WHEEL = [56, 62, 76]; // wheel tyre disc
const HUB = [104, 112, 130]; // wheel hub disc
const SPRING_A = [62, 66, 78]; // undercarriage spring coil
const SPRING_B = [38, 42, 52]; // undercarriage spring coil
const VENT = [16, 22, 34]; // louvred engine vent slat
const RAIL = [148, 158, 178]; // handrail
const CAB_GLASS = [255, 190, 110]; // warm side cab glazing (emissive)
const CAB_DASH = [255, 170, 90]; // warm cab dash glow (emissive)
const PANE = [150, 190, 220]; // cab panes
const LAMP = [255, 244, 214]; // the bright headlamp (emissive)

// --- sort biases (metres): small, enough to put an overlay in front of the
// backing it sits on, never enough to leap over a genuinely nearer part ---
// The narrow mullion (divider) and the trim ride well in front of the amber
// (amber + 0.6 m) so they stay visible at the oblique angles of the
// ride-along, where a thin face at a small bias can be sorted behind the wall.
const AMBER_B = 0.03;
const OBLIQUE = 0.6;
const B = {
  gasket: 0.02,
  amber: AMBER_B,
  grad: 0.035,
  shadeTop: 0.045,
  div: AMBER_B + OBLIQUE,
  sil: 0.055,
  frame: 0.05,
  bead: 0.065,
  glint: 0.07,
  sill: 0.06,
  stripe: AMBER_B + OBLIQUE,
  seam: 0.02,
  wheel: 0.03,
  spring: 0.02,
  detail: 0.02,
};

// Sutherland-Hodgman clip of a convex face against the half-plane x >= 0.
// Returns the clipped points, or null when the face is entirely at x < 0.
// Exported so cabin.js clips the compartment against the same portal plane.
export function clipX0(pts) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const cur = pts[i];
    const nxt = pts[(i + 1) % n];
    const curIn = cur[0] >= 0;
    const nxtIn = nxt[0] >= 0;
    if (curIn) out.push(cur);
    if (curIn !== nxtIn) {
      const t = (0 - cur[0]) / (nxt[0] - cur[0]);
      out.push([0, cur[1] + (nxt[1] - cur[1]) * t, cur[2] + (nxt[2] - cur[2]) * t]);
    }
  }
  return out.length >= 3 ? out : null;
}

// --- small quad builders, all wound so faceNormal points outwards ---

// A quad at fixed z, facing -Z (the near side).
function quadZ(x0, x1, y0, y1, z, colour, bias = 0) {
  return { pts: [[x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z]], colour, sortBias: bias };
}

// Like quadZ but the top edge is a shallow arc instead of a straight line, so
// a seat-back or curtain silhouette reads as a rounded top rather than a box.
// Keeps quadZ's winding (bottom-right, bottom-left, up the left side, across
// the arc, down the right side) so the outward normal is still -Z.
function roundedTopZ(x0, x1, y0, y1, z, colour, bias = 0) {
  const r = 0.05;
  const pts = [[x1, y0, z], [x0, y0, z], [x0, y1 - r, z]];
  const m = 6;
  for (let i = 1; i < m; i++) {
    const t = i / m;
    pts.push([x0 + t * (x1 - x0), y1 - r * (2 * t - 1) * (2 * t - 1), z]);
  }
  pts.push([x1, y1 - r, z]);
  return { pts, colour, sortBias: bias };
}

// A quad at fixed z, facing +Z (the far side).
function quadZp(x0, x1, y0, y1, z, colour, bias = 0) {
  return { pts: [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], colour, sortBias: bias };
}

// The four end caps of a box-sized rectangle in x/y, wound per direction.
function endCaps(x0, x1, y0, y1, z0, z1, colour) {
  return [
    { pts: [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], colour }, // +x
    { pts: [[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]], colour }, // -x
  ];
}

// A horizontal ring of four quads forming a band `d` metres outside the
// rectangle x0..x1 / y0..y1, at fixed z, facing -Z. Used for the stepped
// gasket, the metal frame and the brass bead around a window.
function bandZ(x0, x1, y0, y1, d, z, colour, bias) {
  return [
    quadZ(x0 - d, x1 + d, y1, y1 + d, z, colour, bias),
    quadZ(x0 - d, x1 + d, y0 - d, y0, z, colour, bias),
    quadZ(x0 - d, x0, y0 - d, y1 + d, z, colour, bias),
    quadZ(x1, x1 + d, y0 - d, y1 + d, z, colour, bias),
  ];
}

// A flat n-gon disc at fixed z, facing -Z, centred on (cx, cy): the circular
// flanged wheel profile. Points run clockwise so the normal points -Z.
function discZ(cx, cy, r, n, z, colour, bias) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a), z]);
  }
  pts.reverse();
  return { pts, colour, sortBias: bias };
}

// A flat n-gon disc at fixed x, facing +X (the direction of travel), centred
// on (cy, cz) in the y-z plane: the circular headlamp bezel. Points run so the
// normal points +X, out of the nose.
function discX(cy, cz, r, n, x, colour, bias, emissive = false) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    pts.push([x, cy + r * Math.cos(a), cz + r * Math.sin(a)]);
  }
  const face = { pts, colour, sortBias: bias };
  if (emissive) face.emissive = true;
  return face;
}

// --- the rolled profiles, the rounded nose and the headlamp ---
// The roof shoulder, the cab roof and the nose are no longer hard rectangular
// edges: each is a continuous rolled profile of ROLL_SPANS smooth arc faces
// carrying per-point normals and an enamel/steel surface, so the sheen rides
// with the car and varies with view and normal. All are wound so faceNormal
// points outwards, towards the -Z camera.

// The number of arc spans in one rolled profile.
const ROLL_SPANS = 6;

// The rolled roof shoulder of one car: a quarter-round roll from the body wall
// (z = -HALF_W at the ceiling) up and inward to the roof, as ROLL_SPANS smooth
// arc faces with a steel sheen anchored at the car origin `originX`. The near
// (-Z) shoulder only; the far side is culled from the camera always.
function rolledShoulder(xa, xb, originX) {
  const faces = [];
  const surface = steelSurface(originX);
  const rise = 0.5;
  const reach = 0.25;
  for (let i = 0; i < ROLL_SPANS; i++) {
    const a0 = (Math.PI / 2) * (i / ROLL_SPANS);
    const a1 = (Math.PI / 2) * ((i + 1) / ROLL_SPANS);
    const ya = CEIL + rise * Math.sin(a0);
    const za = -HALF_W + reach * (1 - Math.cos(a0));
    const yb = CEIL + rise * Math.sin(a1);
    const zb = -HALF_W + reach * (1 - Math.cos(a1));
    const na = [0, Math.sin(a0), -Math.cos(a0)];
    const nb = [0, Math.sin(a1), -Math.cos(a1)];
    faces.push({
      pts: [[xb, ya, za], [xa, ya, za], [xa, yb, zb], [xb, yb, zb]],
      normals: [na, na, nb, nb],
      colour: SNOW,
      surface,
      sortBias: B.seam,
    });
  }
  return faces;
}

// The rolled edge of the rectangular cab roof: a quarter-round rounding the
// cab roof's top -Z corner, from the roof top (normal +Y) down the cab side
// (normal -Z), as ROLL_SPANS smooth arc faces with a steel sheen.
function cabRoofRoll(xa, xb, originX) {
  const faces = [];
  const surface = steelSurface(originX);
  const R = 0.15;
  const yTop = 36.4;
  const zSide = -1.1;
  for (let i = 0; i < ROLL_SPANS; i++) {
    const a0 = (Math.PI / 2) * (i / ROLL_SPANS);
    const a1 = (Math.PI / 2) * ((i + 1) / ROLL_SPANS);
    const ya = yTop - R + R * Math.cos(a0);
    const za = zSide + R - R * Math.sin(a0);
    const yb = yTop - R + R * Math.cos(a1);
    const zb = zSide + R - R * Math.sin(a1);
    const na = [0, Math.cos(a0), -Math.sin(a0)];
    const nb = [0, Math.cos(a1), -Math.sin(a1)];
    faces.push({
      pts: [[xa, ya, za], [xb, ya, za], [xb, yb, zb], [xa, yb, zb]],
      normals: [na, na, nb, nb],
      colour: ROOF,
      surface,
      sortBias: B.seam,
    });
  }
  return faces;
}

// The rounded front nose: a quarter-round rounding the engine's leading -Z
// vertical edge, from the nose front (normal +X) around to the side (normal
// -Z), as ROLL_SPANS smooth arc faces with an enamel sheen anchored at the
// engine centre. Gives the nose its depth instead of a flat rectangular
// corner. `nx` is the engine nose x, `originX` the sheen anchor.
function noseRound(nx, originX) {
  const faces = [];
  const surface = enamelSurface(originX);
  const R = 0.34;
  const y0 = FLOOR;
  const y1 = 35.2;
  for (let i = 0; i < ROLL_SPANS; i++) {
    const a0 = (Math.PI / 2) * (i / ROLL_SPANS);
    const a1 = (Math.PI / 2) * ((i + 1) / ROLL_SPANS);
    const x0 = nx - R + R * Math.cos(a0);
    const z0 = -HALF_W + R - R * Math.sin(a0);
    const x1 = nx - R + R * Math.cos(a1);
    const z1 = -HALF_W + R - R * Math.sin(a1);
    const n0 = [Math.cos(a0), 0, -Math.sin(a0)];
    const n1 = [Math.cos(a1), 0, -Math.sin(a1)];
    faces.push({
      pts: [[x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0]],
      normals: [n0, n1, n1, n0],
      colour: BODY,
      surface,
      sortBias: B.seam,
    });
  }
  return faces;
}

// The recessed, layered circular headlamp bezel at the beam origin: a dark
// backing, a metal bezel ring, an inner recess and the bright emissive lamp,
// all circular (24 sides) and layered a touch proud of the nose. Facing +X,
// the direction of the beam.
function headlampFaces(nx) {
  const cy = 33.9;
  const cz = 0;
  return [
    discX(cy, cz, 0.52, 24, nx + 0.002, [12, 14, 20], B.detail),
    discX(cy, cz, 0.44, 24, nx + 0.008, FRAME, B.detail + 0.01),
    discX(cy, cz, 0.36, 24, nx + 0.014, GASKET2, B.detail + 0.02),
    discX(cy, cz, 0.28, 24, nx + 0.02, LAMP, B.detail + 0.03, true),
  ];
}

// --- the window bay ---
// The two curtain / seat-back silhouettes of one amber bay, from its seed:
// height, width and an offset along the lower edge (0..1 of the clear width).
// A pure hash, so it is stable; distinct seeds give distinct dressing, so no
// two bays repeat the same seat. Exported so the tests can check the variation.
export function bayDressing(seed) {
  const out = [];
  for (let i = 0; i < 2; i++) {
    const h = 0.2 + 0.22 * hash2(seed * 31 + 7, i * 13 + 3);
    const wa = 0.16 + 0.3 * hash2(seed * 17 + 1, i * 7 + 5);
    const off = 0.08 + (BAY_W - 0.16 - wa) * hash2(seed * 11 + 5, i * 3 + 11);
    out.push({ h, wa, off, top: i === 0 });
  }
  return out;
}

// One bay of a coach at local centre lx, on the near (-Z) wall at z. `open`
// is the selected opening: it gets the full frame but no amber and no
// interior dressing, and the clear aperture BAY_W x BAY_H stays untouched.
// The amber bays carry gradient-like bands, an inner shade at the top, a
// narrow off-centre divider and varied curtains / seat-back silhouettes
// along the lower edge; every variant is a pure hash of `seed`, so it is
// stable and distinct per bay.
function bayFaces(lx, z, open, seed) {
  const faces = [];
  const x0 = lx - BAY_W / 2;
  const x1 = lx + BAY_W / 2;
  const y0 = BAY_Y - BAY_H / 2;
  const y1 = BAY_Y + BAY_H / 2;
  if (!open) {
    // The amber rectangle, then the gradient-like bands over it.
    faces.push(quadZ(x0, x1, y0, y1, z, AMBER, B.amber));
    faces.push(quadZ(x0, x1, y1 - 0.34, y1, z, AMBER_TOP, B.grad));
    faces.push(quadZ(x0, x1, y0, y0 + 0.22, z, AMBER_BOT, B.grad));
    // The inner shade at the top.
    faces.push(quadZ(x0, x1, y1 - 0.14, y1, z, SHADE_TOP, B.shadeTop));
    // The narrow vertical divider, off centre so the warm centre stays clear.
    faces.push(quadZ(lx - 0.39, lx - 0.34, y0, y1, z, DIV_C, B.div));
    // Varied curtains or seat-back silhouettes along the lower edge, each
    // with a shallow rounded top instead of a square block.
    for (const d of bayDressing(seed)) {
      faces.push(
        roundedTopZ(x0 + d.off, x0 + d.off + d.wa, y0, y0 + d.h, z,
          d.top ? SIL_A : SIL_B, B.sil),
      );
    }
    // One shared tag over the bay's seven faces, so the glass pass can find
    // them all from any one of them; the amber fill is the bay's base quad.
    const bayTag = { seed };
    for (const f of faces) f.bayTag = bayTag;
    faces[0].bayBase = true;
  }
  // The frame group, on every bay and on the opening alike.
  faces.push(...bandZ(x0, x1, y0, y1, 0.18, z, GASKET, B.gasket));
  faces.push(...bandZ(x0, x1, y0, y1, 0.1, z, GASKET2, B.gasket));
  faces.push(...bandZ(x0, x1, y0, y1, 0.1, z, FRAME, B.frame));
  faces.push(...bandZ(x0, x1, y0, y1, 0.025, z, BRASS, B.bead));
  // The icy blue glint along the top of the frame.
  faces.push(quadZ(x0 - 0.09, x1 + 0.09, y1 + 0.03, y1 + 0.07, z, GLINT, B.glint));
  // The projecting sill: a front face and a bottom face, proud of the wall.
  const zs = z - 0.1;
  faces.push(quadZ(x0 - 0.18, x1 + 0.18, y0 - 0.14, y0 + 0.02, zs, SILL, B.sill));
  faces.push({
    pts: [[x0 - 0.18, y0 - 0.14, zs], [x1 + 0.18, y0 - 0.14, zs], [x1 + 0.18, y0 - 0.12, z], [x0 - 0.18, y0 - 0.12, z]],
    colour: SILL,
    sortBias: B.sill,
  });
  return faces;
}

// --- the -Z wall, split by bay ---
// The wall is split into one segment per bay plus a short end each side, so
// no wall face is long enough to paint over a nearer window and every window
// sits at the centre of its own segment; the windows, frames and trim sit in
// front of their own segment on sort bias. The only hole is the selected
// opening: its segment is split into the bands below, above and beside the
// aperture, and the clear aperture BAY_W x BAY_H stays untouched.
// The spans are shared by the wall, the pinstripes and the roof bevels, so
// every overlay is aligned with the backing it was built on.
function wallSpans(cx) {
  const spans = [[cx - 10, cx - 9]];
  for (let k = -4; k <= 4; k++) spans.push([cx + 2 * k - 1, cx + 2 * k + 1]);
  spans.push([cx + 9, cx + 10]);
  return spans;
}

function nearWallFaces(cx, open) {
  const faces = [];
  const z = -HALF_W;
  // The wall carries the enamel vertical bands: occluded below the sills, the
  // body midtone exactly through the middle, a cold sky lift at the top.
  const bands = wallBands(BODY, FLOOR, CEIL, 10);
  for (const [xa, xb] of wallSpans(cx)) {
    if (open && xa === cx - 1) {
      const ox0 = cx - BAY_W / 2;
      const ox1 = cx + BAY_W / 2;
      faces.push(...bandedWall(xa, ox0, FLOOR, CEIL, z, bands));
      faces.push(...bandedWall(ox1, xb, FLOOR, CEIL, z, bands));
      faces.push(...bandedWall(ox0, ox1, FLOOR, BAY_Y - BAY_H / 2, z, bands));
      faces.push(...bandedWall(ox0, ox1, BAY_Y + BAY_H / 2, CEIL, z, bands));
    } else {
      faces.push(...bandedWall(xa, xb, FLOOR, CEIL, z, bands));
    }
  }
  return faces;
}

// The paired cream/gold pinstripes below the windows and the inset panel
// seams, both split on the wall spans so a long trim never overpaints a
// nearer part.
function trimFaces(cx) {
  const faces = [];
  const z = -HALF_W - 0.012;
  for (const [xa, xb] of wallSpans(cx)) {
    faces.push(quadZ(xa, xb, 33.28, 33.36, z, CREAM, B.stripe));
    faces.push(quadZ(xa, xb, 33.18, 33.24, z, GOLD, B.stripe));
  }
  for (let k = -4; k <= 4; k++) {
    const xs = cx + 2 * k + 1;
    faces.push(quadZ(xs - 0.015, xs + 0.015, FLOOR + 0.3, CEIL - 0.3, -HALF_W - 0.006, SEAM, 0.1));
  }
  return faces;
}

// --- the running gear ---
// One bogie: a dark box, circular flanged wheel discs on the near side (24
// sides, so the rim reads as a curve at size) and dimensional spring coils
// between the wheels and the sill. The springs are the existing suspension.
function bogieFaces(cx) {
  const faces = box([cx - 1.6, 32, -1.2], [cx + 1.6, FLOOR, 1.2], BOGEY);
  for (const wx of [cx - 1.05, cx + 1.05]) {
    faces.push(discZ(wx, 32.32, 0.46, 24, -1.26, FLANGE, B.wheel));
    faces.push(discZ(wx, 32.32, 0.4, 24, -1.27, WHEEL, B.wheel + 0.01));
    faces.push(discZ(wx, 32.32, 0.15, 12, -1.28, HUB, B.wheel + 0.02));
    for (let i = 0; i < 3; i++) {
      faces.push(
        quadZ(wx - 0.16, wx + 0.16, 32.35 + i * 0.06, 32.39 + i * 0.06, -1.24,
          i % 2 === 0 ? SPRING_A : SPRING_B, B.spring),
      );
    }
  }
  return faces;
}

// --- the coaches ---
// A coach centred on cx. `isFirst` gets the -Z wall built as segments around
// the opening at local x = 0 instead of a solid wall, so the camera can pass
// through; the rest is the same shell as any coach. Both ends are closed with
// body-coloured caps so no coach reads open from outside.
function coachFaces(cx, isFirst, seed) {
  const faces = [];
  const x0 = cx - COACH_LEN / 2;
  const x1 = cx + COACH_LEN / 2;
  // The closed ends.
  faces.push(...endCaps(x0, x1, FLOOR, CEIL, -HALF_W, HALF_W, BODY));
  // The far (+Z) wall, one quad: it is culled from the near side always.
  faces.push(quadZp(x0, x1, FLOOR, CEIL, HALF_W, BODY));
  // The near (-Z) wall, split by bay, then the nine bays with their frames.
  // Each bay gets its own stable seed (coach seed and bay index combined), so
  // no two bays repeat the same seat dressing.
  faces.push(...nearWallFaces(cx, isFirst));
  for (let k = -4; k <= 4; k++) {
    const baySeed = seed * 1000 + (k + 4);
    faces.push(...bayFaces(cx + 2 * k, -HALF_W, isFirst && k === 0, baySeed));
  }
  // The trim, the roof, the rolled shoulders and the sill (also segmented, so
  // no long face can paint over a nearer trim piece).
  faces.push(...trimFaces(cx));
  faces.push(...box([x0, CEIL, -1.35], [x1, CEIL + 0.5, 1.35], ROOF));
  // The rolled roof shoulder: six smooth arc spans per wall span, with a
  // steel sheen anchored at the car centre.
  for (const [xa, xb] of wallSpans(cx)) {
    faces.push(...rolledShoulder(xa, xb, cx));
  }
  for (let k = 0; k < 10; k++) {
    faces.push(quadZ(x0 + 2 * k, x0 + 2 * k + 2, 32.4, FLOOR, -HALF_W, SILL));
  }
  faces.push(...bogieFaces(cx - 6.5));
  faces.push(...bogieFaces(cx + 6.5));
  return faces;
}

// --- the couplers ---
// Dark concertina connectors between the cars: six alternating pleats across
// the gap, from y0 up to yTop, plus the dark box that closes the slot. The
// engine gap runs from just below the floor (32.9) to the engine roof (35.2)
// so no open air shows between the cars; the coach gaps run floor to roof.
function connectorFaces(xa, xb, y0, yTop) {
  const faces = [];
  const n = 6;
  const w = (xb - xa) / n;
  for (let i = 0; i < n; i++) {
    const x0 = xa + i * w;
    faces.push(
      quadZ(x0, x0 + w, y0, yTop, i % 2 === 0 ? -1.5 : -1.42,
        i % 2 === 0 ? CONNECT_A : CONNECT_B, 0.01),
    );
  }
  faces.push(...box([xa, y0, -1.3], [xb, yTop, 1.3], CONNECT_A));
  return faces;
}

// The coupler bar that bridges the engine-coach gap under the concertina, at
// y = 32.6, so the two undercarriages read as coupled rather than floating.
function couplerBarFaces(xa, xb) {
  return box([xa - 0.4, 32.44, -1.0], [xb + 0.4, 32.76, 1.0], COUPLER);
}

// --- the locomotive ---
// The 20 m engine: midnight blue enamel body with the -Z side split by
// metre, a raised cab with side glazing and a warm dash, repeated louvred
// vents, a cream lightning stripe, access panels, handrails, wheel detail
// and a closed nose. No open ends, no flat black mass.
function engineFaces(nx) {
  const faces = [];
  const x0 = nx - COACH_LEN;
  const x1 = nx;
  // The body: top, far side and ends; the near side in 2 m segments. The top's
  // -Z edge is rolled off with the nose arc (the same six spans noseRound uses)
  // so the leading corner is not square, and the front end cap is trimmed to
  // begin at z = -HALF_W + 0.34 so it does not cover the nose round either.
  const noseArc = [];
  for (let i = 0; i <= 6; i++) {
    const a = (Math.PI / 2) * (i / 6);
    noseArc.push([nx - 0.34 + 0.34 * Math.cos(a), 35.2, -HALF_W + 0.34 - 0.34 * Math.sin(a)]);
  }
  faces.push({
    pts: [[x0, 35.2, HALF_W], [x1, 35.2, HALF_W], ...noseArc, [x0, 35.2, -HALF_W]],
    colour: BODY,
  });
  faces.push(quadZp(x0, x1, FLOOR, 35.2, HALF_W, BODY));
  // The rear end cap (full) and the front end cap, trimmed at the nose round.
  faces.push({
    pts: [[x0, FLOOR, HALF_W], [x0, 35.2, HALF_W], [x0, 35.2, -HALF_W], [x0, FLOOR, -HALF_W]],
    colour: BODY,
  });
  faces.push({
    pts: [[x1, FLOOR, -HALF_W + 0.34], [x1, 35.2, -HALF_W + 0.34], [x1, 35.2, HALF_W], [x1, FLOOR, HALF_W]],
    colour: BODY,
  });
  // The near wall, in 2 m segments, carrying the enamel vertical bands; the
  // last segment stops at nx - 0.34, where the nose round takes over.
  const bodyBands = wallBands(BODY, FLOOR, 35.2, 10);
  for (let k = 0; k < 10; k++) {
    const xb = k === 9 ? nx - 0.34 : x0 + 2 * k + 2;
    faces.push(...bandedWall(x0 + 2 * k, xb, FLOOR, 35.2, -HALF_W, bodyBands));
  }
  // The raised cab, its -Z side split into four segments.
  const cx0 = nx - 8;
  const cx1 = nx - 0.8;
  faces.push(...box([cx0, 35.2, -1.4], [cx1, 36.1, 1.4], BODY));
  for (let k = 0; k < 4; k++) {
    const xa = cx0 + (cx1 - cx0) * (k / 4);
    const xb = cx0 + (cx1 - cx0) * ((k + 1) / 4);
    faces.push(quadZ(xa, xb, 35.2, 36.1, -1.4, BODY));
  }
  // A bevelled, snow-dust roof over the cab, its near top edge rolled smooth.
  // The roof is no longer a plain box: the top stops at z = -0.95 and the near
  // wall stops at y = 36.25, so the cabRoofRoll arc is exposed, and both end
  // caps carry the rolled outline, so no square corner survives.
  const rx0 = cx0;
  const rx1 = cx1 + 0.4;
  const roll = [];
  for (let i = 0; i <= ROLL_SPANS; i++) {
    const a = (Math.PI / 2) * (1 - i / ROLL_SPANS);
    roll.push([36.25 + 0.15 * Math.cos(a), -0.95 - 0.15 * Math.sin(a)]);
  }
  // End caps: the y-z outline with the top -Z corner cut by the roll arc.
  faces.push({
    pts: [[rx1, 36.1, -1.1], ...roll.map(([y, z]) => [rx1, y, z]), [rx1, 36.4, 1.1], [rx1, 36.1, 1.1]],
    colour: ROOF,
  });
  faces.push({
    pts: [[rx0, 36.1, 1.1], [rx0, 36.4, 1.1], ...roll.slice().reverse().map(([y, z]) => [rx0, y, z]), [rx0, 36.1, -1.1]],
    colour: ROOF,
  });
  // Top and near wall trimmed to the roll; bottom and far wall full.
  faces.push({
    pts: [[rx0, 36.4, -0.95], [rx0, 36.4, 1.1], [rx1, 36.4, 1.1], [rx1, 36.4, -0.95]],
    colour: ROOF,
  });
  faces.push({
    pts: [[rx0, 36.1, 1.1], [rx0, 36.1, -1.1], [rx1, 36.1, -1.1], [rx1, 36.1, 1.1]],
    colour: ROOF,
  });
  faces.push({
    pts: [[rx0, 36.1, 1.1], [rx1, 36.1, 1.1], [rx1, 36.4, 1.1], [rx0, 36.4, 1.1]],
    colour: ROOF,
  });
  faces.push({
    pts: [[rx1, 36.1, -1.1], [rx0, 36.1, -1.1], [rx0, 36.25, -1.1], [rx1, 36.25, -1.1]],
    colour: ROOF,
  });
  faces.push(...cabRoofRoll(cx0, cx1 + 0.4, nx - 10));
  // The raked windscreen backing, then the paired panes a touch proud of it.
  const xb = nx - 0.4;
  const xt = nx - 0.8;
  const yb = 35.2;
  const yt = 36.1;
  const inv = 0.02 / Math.hypot(0.4, yt - yb);
  const ox = (yt - yb) * inv;
  const oy = 0.4 * inv;
  faces.push({
    pts: [[xb, yb, 1.4], [xb, yb, -1.4], [xt, yt, -1.4], [xt, yt, 1.4]],
    colour: BODY,
  });
  for (const s of [-0.62, 0.62]) {
    faces.push({
      pts: [
        [xb + ox, yb + oy, s + 0.4],
        [xb + ox, yb + oy, s - 0.4],
        [xt + ox, yt + oy, s - 0.4],
        [xt + ox, yt + oy, s + 0.4],
      ],
      colour: PANE,
      emissive: true,
    });
  }
  // The side cab glazing, one pane per cab segment, and the warm dash glow,
  // one strip per segment: small enough that the sort bias is reliable.
  for (let k = 0; k < 4; k++) {
    const xa = cx0 + 1.8 * k;
    faces.push(quadZ(xa + 0.4, xa + 1.4, 35.45, 35.95, -1.41, CAB_GLASS, 0.08));
    faces.push(quadZ(xa, xa + 1.8, 35.28, 35.4, -1.41, CAB_DASH, 0.08));
  }
  // The repeated louvred engine vents: three groups of four slats.
  for (let g = 0; g < 3; g++) {
    const gx = nx - 18 + g * 4.5;
    for (let i = 0; i < 4; i++) {
      faces.push(quadZ(gx, gx + 1.8, 34.2 + i * 0.17, 34.28 + i * 0.17, -HALF_W - 0.012, VENT, 0.05));
    }
  }
  // The cream lightning stripe, in 2 m segments aligned with the body; the
  // last segment stops at nx - 0.34, where the nose round takes over.
  for (let k = 0; k < 10; k++) {
    const xa = x0 + 2 * k;
    const xs = k === 9 ? nx - 0.34 : xa + 2;
    faces.push(quadZ(xa, xs, 33.86, 33.96, -HALF_W - 0.014, CREAM, B.stripe));
  }
  // The access panels: a darker inset with a fine bright top seam, aligned
  // with the body segments.
  for (const px of [x0 + 4, x0 + 10]) {
    faces.push(quadZ(px, px + 2, 33.1, 34.5, -HALF_W - 0.008, [24, 42, 66], 0.05));
    faces.push(quadZ(px, px + 2, 34.5, 34.54, -HALF_W - 0.01, [120, 140, 168], 0.05));
  }
  // The handrails, in 2 m segments aligned with the body; the last segment
  // stops at nx - 0.34, where the nose round takes over.
  for (let k = 0; k < 10; k++) {
    const xa = x0 + 2 * k;
    const xs = k === 9 ? nx - 0.34 : xa + 2;
    faces.push(quadZ(xa, xs, 33.02, 33.08, -HALF_W - 0.02, RAIL, 0.05));
  }
  // The recessed, layered circular headlamp bezel at the beam origin, facing
  // +X, the direction of the beam.
  faces.push(...headlampFaces(nx));
  // The rounded front nose: a quarter-round roll off the leading -Z edge,
  // from the nose front around to the side, with the enamel sheen.
  faces.push(...noseRound(nx, nx - 10));
  // Wheel bogies.
  faces.push(...bogieFaces(nx - 15));
  faces.push(...bogieFaces(nx - 5));
  return faces;
}

// All train faces at time t, clipped at the portal plane x = 0. Every face
// carries `exterior: true` so the scene shades the train with its one cold
// enamel shade, and a small sortBias so its overlays sit in front of the
// backing they were built on.
export function trainFaces(t) {
  const nx = noseX(t);
  const cx = coachX(t);
  const faces = [];
  faces.push(...engineFaces(nx));
  for (let i = 0; i < N_COACHES; i++) {
    faces.push(...coachFaces(cx - PITCH * i, i === 0, i + 1));
  }
  // The concertina connectors: engine to first coach (floor line to engine
  // roof, plus a coupler bar under it), then coach to coach (floor to roof).
  faces.push(...connectorFaces(cx + 10, nx - 20, 32.9, 35.2));
  faces.push(...couplerBarFaces(cx + 10, nx - 20));
  for (let i = 0; i < N_COACHES - 1; i++) {
    faces.push(...connectorFaces(cx - PITCH * i - 11, cx - PITCH * i - 10, FLOOR, CEIL + 0.5));
  }
  // Clip at x = 0: keep only the part that has come out of the portal.
  const out = [];
  for (const f of faces) {
    const pts = clipX0(f.pts);
    if (pts) out.push({ ...f, pts, exterior: true });
  }
  return out;
}