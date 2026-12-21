// The train: a locomotive and four coaches, drawn as mesh faces in world
// metres. The rail runs along +X at y = 32, z = 0; the train is 3.2 m wide
// (z from -1.6 to +1.6). The engine nose is at noseX(t) and the selected
// first coach is centred at coachX(t); both come from timeline.js so the
// train, the cabin and the camera all share one world.
//
// The train is clipped at the portal plane x = 0: before the nose reaches it
// (t < 6) nothing of the train is visible, and after that only the part that
// has come out is drawn. No Node imports; browser-safe. No Math.random.

import { box } from './mesh.js';
import { noseX, coachX } from './timeline.js';

// Materials, blocked in for now; detailed dressing is a later ticket.
const BODY = [44, 60, 82]; // dark steel blue
const ROOF = [186, 196, 212]; // snowy, bevelled roof
const SILL = [22, 26, 36]; // dark sill
const BOGEY = [30, 32, 40]; // wheel bogies
const STRIPE = [116, 138, 168]; // slim stripe
const AMBER = [255, 178, 70]; // lit window bays (emissive)
const LAMP = [255, 244, 214]; // the bright headlamp (emissive)
const PANE = [150, 190, 220]; // cab panes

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

// The nine window bays of a coach, as amber quads on the -Z and +Z walls at
// the given z, each `w` wide and `h` tall, centred on BAY_Y. `skip` is the
// local x of a bay to leave out (the opening); it may be null.
function bays(cx, z, facing, skip) {
  const faces = [];
  for (let k = -4; k <= 4; k++) {
    const lx = k * BAY_PITCH;
    if (lx === skip) continue;
    const x0 = cx + lx - BAY_W / 2;
    const x1 = cx + lx + BAY_W / 2;
    const y0 = BAY_Y - BAY_H / 2;
    const y1 = BAY_Y + BAY_H / 2;
    // Wound so the normal points along `facing` (the outward direction):
    // the -Z wall's bays face -Z, the +Z wall's bays face +Z.
    const pts =
      facing < 0
        ? [[x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z]]
        : [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
    faces.push({ pts, colour: AMBER, emissive: true });
  }
  return faces;
}

// One bogie: a dark box under the body, centred on x = cx.
function bogie(cx) {
  return box([cx - 1.6, 32, -1.2], [cx + 1.6, FLOOR, 1.2], BOGEY);
}

// The locomotive, nose at nx. A dark steel blue body with a raised, rounded
// cab at the front, paired cab panes, a bright lamp and wheel bogies.
function engineFaces(nx) {
  const faces = [];
  // Main body.
  faces.push(...box([nx - COACH_LEN, FLOOR, -HALF_W], [nx, 35.2, HALF_W], BODY));
  // Raised cab at the front; the windscreen rakes back 0.4 m from the sill
  // line to the roof line, so the cab front is a slope, not a wall.
  faces.push(...box([nx - 8, 35.2, -1.4], [nx - 0.8, 36.1, 1.4], BODY));
  // A bevelled, snow-dust roof over the cab.
  faces.push(...box([nx - 8, 36.1, -1.1], [nx - 0.4, 36.4, 1.1], ROOF));
  // The raked windscreen backing, then the paired panes a touch proud of it.
  // Both are wound so their normal points +X, the way the engine runs.
  const xb = nx - 0.4;
  const xt = nx - 0.8;
  const yb = 35.2;
  const yt = 36.1;
  const inv = 0.02 / Math.hypot(0.4, yt - yb); // pane offset along the slope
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
  // The bright lamp, low on the nose, facing +X.
  faces.push({
    pts: [[nx + 0.02, 33.6, 0.3], [nx + 0.02, 33.6, -0.3], [nx + 0.02, 34.2, -0.3], [nx + 0.02, 34.2, 0.3]],
    colour: LAMP,
    emissive: true,
  });
  // Wheel bogies.
  faces.push(...bogie(nx - 15));
  faces.push(...bogie(nx - 5));
  return faces;
}

// A coach centred on cx. The first coach (isFirst) gets the -Z wall built as
// strips around the opening at local x = 0 instead of a solid box, so the
// camera can pass through; the rest is the same shell as any coach.
function coachFaces(cx, isFirst) {
  const faces = [];
  const x0 = cx - COACH_LEN / 2;
  const x1 = cx + COACH_LEN / 2;
  if (isFirst) {
    // -Z wall as four strips around the opening, leaving it clear.
    const ox0 = cx - BAY_W / 2;
    const ox1 = cx + BAY_W / 2;
    const oy0 = BAY_Y - BAY_H / 2;
    const oy1 = BAY_Y + BAY_H / 2;
    const z = -HALF_W;
    // Wall strips wound to face -Z (outward), so the portal side sees them.
    faces.push({ pts: [[x0, CEIL, z], [ox0, CEIL, z], [ox0, FLOOR, z], [x0, FLOOR, z]], colour: BODY });
    faces.push({ pts: [[ox1, CEIL, z], [x1, CEIL, z], [x1, FLOOR, z], [ox1, FLOOR, z]], colour: BODY });
    faces.push({ pts: [[ox0, oy0, z], [ox1, oy0, z], [ox1, FLOOR, z], [ox0, FLOOR, z]], colour: BODY });
    faces.push({ pts: [[ox0, CEIL, z], [ox1, CEIL, z], [ox1, oy1, z], [ox0, oy1, z]], colour: BODY });
    // The other eight bays on the -Z wall.
    faces.push(...bays(cx, z, -1, 0));
  } else {
    // A solid shell: the -Z and +Z walls are part of the body box.
    faces.push(...box([x0, FLOOR, -HALF_W], [x1, CEIL, HALF_W], BODY));
    faces.push(...bays(cx, -HALF_W, -1, null));
  }
  // +Z wall bays (the far side), on every coach.
  faces.push(...bays(cx, HALF_W, 1, null));
  // Bevelled snowy roof.
  faces.push(...box([x0, CEIL, -1.35], [x1, CEIL + 0.5, 1.35], ROOF));
  // Dark sill along the bottom.
  faces.push(...box([x0, 32.4, -HALF_W], [x1, FLOOR, HALF_W], SILL));
  // Slim stripe along the -Z side, wound to face -Z (outward).
  faces.push({
    pts: [[x0, 33.55, -HALF_W - 0.01], [x1, 33.55, -HALF_W - 0.01], [x1, 33.35, -HALF_W - 0.01], [x0, 33.35, -HALF_W - 0.01]],
    colour: STRIPE,
  });
  // Wheel bogies.
  faces.push(...bogie(cx - 6.5));
  faces.push(...bogie(cx + 6.5));
  return faces;
}

// All train faces at time t, clipped at the portal plane x = 0.
export function trainFaces(t) {
  const nx = noseX(t);
  const cx = coachX(t);
  const faces = [];
  faces.push(...engineFaces(nx));
  for (let i = 0; i < N_COACHES; i++) {
    faces.push(...coachFaces(cx - PITCH * i, i === 0));
  }
  // Clip at x = 0: keep only the part that has come out of the portal.
  const out = [];
  for (const f of faces) {
    const pts = clipX0(f.pts);
    if (pts) out.push({ ...f, pts });
  }
  return out;
}