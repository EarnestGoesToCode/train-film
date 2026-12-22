// The glass pass: frost, breath fog and soft moving reflections on the
// visible window glass, and the crossing effect on the open entry bay: a warm
// translucent amber light layer that stands in for the lit compartment at a
// distance and dissolves as the lens closes, with every bay contribution
// faded to exactly zero by the lens gap ahead of the near plane. Everything is
// bounded to the glass's own on-screen region and is skipped entirely when no
// pane projects, so the pass costs nothing on a frame without glass.
// Wall-local coordinates keep the detail stable on the swaying coach instead
// of crawling with the lens. The per-pixel helpers write straight into the
// layer and take their time-dependent constants already hoisted, so a frame
// pays for the glass it actually shows. No Node imports; browser-safe. No
// Math.random.

import { project } from './camera.js';
import { smoothstep, mix } from './mathutil.js';
import { vnoise } from './noise.js';
import { coachX } from './timeline.js';
import { coachSway, swayPoint } from './sway.js';
import { sub, cross, dot, normalize } from './vec3.js';
import { shadePaneLight } from './pane-light.js';

// The entry bay and the night panes, in world metres — the same numbers
// train.js and cabin.js build them with, so the glass sits on the real glass.
const BAY_W = 1.48;
const BAY_H = 1.28;
const BAY_Y = 34.4;
const HALF_W = 1.6;

// The lens gap is the metres from the lens to the opening plane, positive
// while the lens is outside. Every bay contribution fades with it: the fade
// starts at 0.85 m and is exactly zero at 0.18 m, ahead of the 0.1 m near
// plane, so the near clipping can never remove a layer that is still lit.
const CLOSE_D0 = 0.18;
const CLOSE_D1 = 0.85;

// The warm translucent amber light layer across the aperture: it ramps in as
// the coach emerges from the portal (its centre clears x = 0 at 7.6 s) and
// dissolves as the lens closes from 4.5 m to 1.6 m, revealing the
// world-space interior behind it. No cut, no geometry switch, no full-screen
// fade — the layer simply stops standing in for the compartment.
const AMBER_IN0 = 7.6;
const AMBER_IN1 = 12;
const AMBER_D0 = 1.6;
const AMBER_D1 = 4.5;
const AMBER_A = 0.58;

// The corner ice fades out beyond this lens distance to its glass, so fine
// detail never crawls on a far pane.
const FERN_D0 = 6;
const FERN_D1 = 14;

// The ordinary bay light's fine detail (pleats, glint) fades out between
// these lens distances, so a far bay keeps its pool and gasket but loses the
// fine stuff first.
const BAY_D0 = 8;
const BAY_D1 = 50;

// The tunnel beat: the moving exterior light stops at 28 s and the centre of
// the glass is near black by 28.7 s.
const T_STOP = 28;
const T_DARK = 28.7;

// The frost rim creeps from 4% to 12% of the pane width over the approach.
const RIM_MIN = 0.04;
const RIM_MAX = 0.12;

// The lens is in the compartment once it has passed the opening plane, exactly
// as scene.js decides; the bay overlay is an outside-only effect.
function lensInside(cam, cx) {
  return (
    cam.pos[2] > -1.6 &&
    cam.pos[0] >= cx - 10.2 &&
    cam.pos[0] <= cx + 10.2 &&
    cam.pos[1] >= 32.9 &&
    cam.pos[1] <= 35.9
  );
}

// --- the wall-local frame ---
// The glass detail is anchored to the wall, not to the projected bounding box,
// so it does not crawl as the lens moves. A pane or the bay is a planar quad;
// its local frame is the origin corner plus the two edge vectors. quadUV maps a
// screen pixel to the wall-local (u, v) where the camera ray through it meets
// the quad's plane, and rejects the pixel when the ray is parallel to the plane,
// meets it behind the lens, or lands outside the quad (u or v beyond 0..1). That
// rejection is what keeps the shading on the glass itself instead of the whole
// screen bounding box.
function quadFrame(c0, c1, c3) {
  const bu = sub(c1, c0);
  const bv = sub(c3, c0);
  const bu2 = dot(bu, bu);
  const bv2 = dot(bv, bv);
  if (bu2 <= 1e-12 || bv2 <= 1e-12) return null;
  return { o: c0, bu, bv, n: normalize(cross(bu, bv)), bu2, bv2 };
}

// The wall-local (u, v) of the screen pixel (sx, sy) on the quad's plane, or
// null when the pixel is not on the glass. The pair is written into one shared
// scratch array — the whole pass reuses it, so no pixel allocates — and the ray
// direction is built inline (unnormalised is fine: the intersection point is
// the same).
const UV = [0, 0];
function quadUV(cam, q, sx, sy) {
  const ax = sx - cam.width / 2;
  const ay = cam.height / 2 - sy;
  const dx = cam.forward[0] * cam.focal + cam.right[0] * ax + cam.up[0] * ay;
  const dy = cam.forward[1] * cam.focal + cam.right[1] * ax + cam.up[1] * ay;
  const dz = cam.forward[2] * cam.focal + cam.right[2] * ax + cam.up[2] * ay;
  const den = q.n[0] * dx + q.n[1] * dy + q.n[2] * dz;
  if (den > -1e-9 && den < 1e-9) return null;
  const t =
    (q.n[0] * (q.o[0] - cam.pos[0]) +
      q.n[1] * (q.o[1] - cam.pos[1]) +
      q.n[2] * (q.o[2] - cam.pos[2])) /
    den;
  if (t <= 0) return null;
  const rx = cam.pos[0] + t * dx - q.o[0];
  const ry = cam.pos[1] + t * dy - q.o[1];
  const rz = cam.pos[2] + t * dz - q.o[2];
  const u = (rx * q.bu[0] + ry * q.bu[1] + rz * q.bu[2]) / q.bu2;
  const v = (rx * q.bv[0] + ry * q.bv[1] + rz * q.bv[2]) / q.bv2;
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  UV[0] = u;
  UV[1] = v;
  return UV;
}

// --- the corner ice ---
// Fine broken branching fernlike ice growing in from two opposite corners of
// the glass, anchored to the wall-local UVs so it rides the swaying pane
// instead of crawling with the lens. Two sheared ridged value noises give two
// families of crest lines; their union is the branching vein network, a coarse
// third noise breaks it into shards, and the reach dies out a third of the way
// in so the centres stay clear. A pixel outside both corners' reach pays one
// squared-distance compare and nothing else.
const FERN_REACH = 0.34;
const FERN_FREQ = 14;
const FERN_CORNERS = [
  [0, 0],
  [1, 1],
];

function fernIce(u, v) {
  let sum = 0;
  for (let i = 0; i < 2; i++) {
    const du = u - FERN_CORNERS[i][0];
    const dv = v - FERN_CORNERS[i][1];
    const d2 = du * du + dv * dv;
    if (d2 > FERN_REACH * FERN_REACH) continue;
    const pu = du * FERN_FREQ;
    const pv = dv * FERN_FREQ;
    const r1 = 1 - Math.abs(2 * vnoise(pu + 3.1, pv + 7.7) - 1);
    const r2 = 1 - Math.abs(2 * vnoise(pu * 0.83 + 9.2, pv * 1.21 + 4.3) - 1);
    // The union of the two crest families: thin branching veins, not blobs.
    const vein = smoothstep(0.75, 0.95, Math.max(r1, r2));
    if (vein <= 0) continue;
    const brk = smoothstep(0.25, 0.5, vnoise(pu * 0.35 + 5.5, pv * 0.35 + 1.4));
    sum += vein * brk * (1 - smoothstep(0, FERN_REACH, Math.sqrt(d2)));
  }
  return sum;
}

// --- the pane glass ---
// The glass shading at one wall-local point (u, v) of a pane at time t, written
// straight into the layer at pixel index i4. u runs across the pane's width and
// v up its height, both 0..1, so the edge distance min(u, 1-u, v, 1-v) is 0 at
// the frame and 0.5 at the centre: the frost stays at the rim and the centre
// reads clear. The only per-pixel noise is the frost grain, and it is evaluated
// only inside the creeping rim, so the cost is bounded to the rim itself.
// `k` carries the time-dependent constants hoisted once per frame.
function shadePane(d, i4, u, v, k) {
  let r = d[i4];
  let g = d[i4 + 1];
  let b = d[i4 + 2];
  // The creeping granular rim: smooth value noise, soft-edged, centre clear.
  const edge = Math.min(u, 1 - u, v, 1 - v);
  const band = 1 - smoothstep(0, k.rim, edge);
  if (band > 0) {
    const grain = vnoise(u * 11.3 + 2.7, v * 11.3 + 9.1);
    const frost = band * (0.35 + 0.65 * grain);
    const a = 0.5 * frost;
    r += (226 - r) * a;
    g += (233 - g) * a;
    b += (240 - b) * a;
  }
  // The breath condensation: a soft irregular patch, lit faintly from within.
  const cond =
    0.5 +
    0.5 *
      Math.sin(u * 5.1 + v * 3.7 + k.t * 0.21) *
      Math.sin(v * 6.3 - u * 2.9 - k.t * 0.13);
  const condPatch = smoothstep(0.62, 0.95, cond) * k.condGrow * (1 - 0.85 * k.dark);
  if (condPatch > 0) {
    const a = 0.15 * condPatch;
    r += (206 - r) * a;
    g += (214 - g) * a;
    b += (222 - b) * a;
  }
  // The corner ice: fine white-blue ferns at two opposite corners, centres
  // clear, faded with the lens distance to this pane.
  if (k.fern > 0) {
    const fern = fernIce(u, v);
    if (fern > 0) {
      const a = 0.45 * fern * k.fern;
      r += (210 - r) * a;
      g += (230 - g) * a;
      b += (244 - b) * a;
    }
  }
  // The rushing silhouettes of the cold exterior, gone with the light at 28 s.
  if (k.silAmt > 0) {
    const sil = 0.5 + 0.5 * Math.sin(u * 9.7 + k.t * 2.4 + Math.sin(v * 4.3 + k.t * 0.7));
    const shape = smoothstep(0.55, 0.85, sil) * k.silAmt;
    if (shape > 0) {
      const a = 0.38 * shape;
      r -= r * a;
      g -= g * a;
      b -= b * a * 0.85;
    }
  }
  // The faint diagonal reflection: a cold sheen before the tunnel, a warm one
  // after, so the glass never reads fully matte.
  const diag = (u + v) * 0.5;
  const refl = Math.max(0, 1 - Math.abs(diag - 0.5) * 5);
  if (refl > 0) {
    const a = refl * (0.07 + 0.05 * k.dark);
    r += (255 - r) * a * (0.75 + 0.25 * k.dark);
    g += (236 - g) * a * (0.85 + 0.15 * k.dark);
    b += (214 - b) * a * (1 - 0.55 * k.dark);
  }
  d[i4] = r;
  d[i4 + 1] = g;
  d[i4 + 2] = b;
}

// Shades every visible night pane into the layer. `faces` and `ids` come from
// the train draw that just ran: a pane is worked on only where its own face id
// is on the pixel, so occlusion is respected for free, and a pane that is not
// on screen or wholly behind the lens costs nothing.
function drawPaneGlass(layer, cam, faces, ids, t) {
  // The time-dependent constants, hoisted once for the whole pass.
  const k = {
    t,
    dark: smoothstep(T_STOP, T_DARK, t),
    rim: mix(RIM_MIN, RIM_MAX, smoothstep(14, 29, t)),
    condGrow: smoothstep(15, 24, t),
    silAmt: 1 - smoothstep(T_STOP, T_DARK, t),
    // Rewritten per face below: the corner ice on that pane fades with the
    // lens distance to it.
    fern: 1,
  };
  const d = layer.data;
  const w = cam.width;
  const h = cam.height;
  // The ordinary bay light is an exterior-only effect, exactly like the bay
  // overlay: with the lens inside the compartment there is no exterior glass
  // to light, and the selected opening is never tagged, so it stays clear.
  const outside = !lensInside(cam, coachX(t));
  // The pane light's frame constants, hoisted once for the whole pass; the
  // per-bay side and detail are rewritten below.
  const kl = {
    amt: 1,
    ang: Math.atan2(cam.forward[0], cam.forward[2]),
    side: 1,
    detail: 1,
  };
  for (let fi = 0; fi < faces.length; fi++) {
    const face = faces[fi];
    const lit = outside && face.bayBase === true;
    if (!face.night && !lit) continue;
    const id = fi + 1;
    // The pane's wall-local frame, so the frost is anchored to the glass and
    // not to the projected box. A pane whose corners are not a quad is out.
    const pts = face.pts;
    if (pts.length < 4) continue;
    const q = quadFrame(pts[0], pts[1], pts[3]);
    if (!q) continue;
    // The lens distance to this pane's centre, shared by the corner ice and
    // the bay light's detail fade.
    const mx = (pts[0][0] + pts[2][0]) / 2 - cam.pos[0];
    const my = (pts[0][1] + pts[2][1]) / 2 - cam.pos[1];
    const mz = (pts[0][2] + pts[2][2]) / 2 - cam.pos[2];
    const dist = Math.sqrt(mx * mx + my * my + mz * mz);
    k.fern = 1 - smoothstep(FERN_D0, FERN_D1, dist);
    if (lit) {
      // The curtain hangs on the side the bay's seed picks, and the fine
      // detail fades out over the bay's distance.
      const seed = face.bayTag.seed;
      kl.side = seed % 2 === 0 ? 1 : -1;
      kl.detail = 1 - smoothstep(BAY_D0, BAY_D1, dist);
    }
    // Project the pane's corners; a pane with a corner behind the lens is out.
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let ok = true;
    for (const p of pts) {
      const pr = project(cam, p);
      if (!pr) {
        ok = false;
        break;
      }
      if (pr.x < minX) minX = pr.x;
      if (pr.x > maxX) maxX = pr.x;
      if (pr.y < minY) minY = pr.y;
      if (pr.y > maxY) maxY = pr.y;
    }
    if (!ok) continue;
    const spanX = maxX - minX;
    const spanY = maxY - minY;
    if (spanX <= 0 || spanY <= 0) continue;
    // Clip the pane's box to the layer; a pane off-screen costs nothing.
    const x0 = Math.max(0, Math.floor(minX));
    const x1 = Math.min(w - 1, Math.ceil(maxX));
    const y0 = Math.max(0, Math.floor(minY));
    const y1 = Math.min(h - 1, Math.ceil(maxY));
    if (x0 > x1 || y0 > y1) continue;
    for (let yy = y0; yy <= y1; yy++) {
      const row = yy * w;
      for (let xx = x0; xx <= x1; xx++) {
        const i4 = (row + xx) * 4;
        if (lit) {
          // Mask to this bay's own tagged faces: the frontmost face at the
          // pixel must carry the same bay tag, so the frame and the
          // neighbouring bays stay untouched and occlusion still holds. The
          // pane's u runs right-to-left in its own winding, so flip it to put
          // 0 at the left edge, as the light expects.
          if (faces[ids[row + xx] - 1]?.bayTag !== face.bayTag) continue;
          const uv = quadUV(cam, q, xx + 0.5, yy + 0.5);
          if (!uv) continue;
          shadePaneLight(d, i4, 1 - uv[0], uv[1], kl);
        } else {
          if (ids[row + xx] !== id) continue;
          const uv = quadUV(cam, q, xx + 0.5, yy + 0.5);
          if (!uv) continue;
          shadePane(d, i4, uv[0], uv[1], k);
        }
      }
    }
  }
}

// --- the open bay ---
// The selected opening has no pane geometry, so from outside the lens the
// glass is projected over the view through the aperture: a warm translucent
// amber light layer that stands in for the lit compartment at a distance, a
// transparent reflection and an amber inner glow, frost around the exact
// edges, a soft fog patch and fine corner ice. Every contribution carries
// `k.close`, which fades the whole layer to exactly zero by the lens gap at
// 0.18 m — ahead of the near plane — so the crossing never loses a layer
// that is still lit. Wall-local (u, v) again, so the frost follows the swayed
// frame. `k` carries the time-dependent constants hoisted once per frame.
function shadeBay(d, i4, u, v, k) {
  let r = d[i4];
  let g = d[i4 + 1];
  let b = d[i4 + 2];
  const edge = Math.min(u, 1 - u, v, 1 - v);
  // Frost around the exact edges, a touch tighter than the pane rim.
  const band = 1 - smoothstep(0, k.rim, edge);
  if (band > 0) {
    const grain = vnoise(u * 12.1 + 4.4, v * 12.1 + 2.2);
    const frost = band * (0.35 + 0.65 * grain);
    const a = 0.45 * frost * k.close;
    r += (224 - r) * a;
    g += (231 - g) * a;
    b += (238 - b) * a;
  }
  // The warm translucent amber light layer: the lit compartment read from
  // outside, across the aperture only. It matches the other windows at a
  // distance and dissolves as the lens closes, revealing the interior.
  if (k.amber > 0) {
    const a = AMBER_A * k.amber * k.close;
    r += (255 - r) * a;
    g += (178 - g) * a;
    b += (70 - b) * a;
  }
  // The amber inner glow: the warm compartment bleeding out through the glass,
  // strongest towards the middle of the aperture.
  if (k.glowAmt > 0) {
    const glow = smoothstep(0.0, 0.5, edge) * k.glowAmt;
    if (glow > 0) {
      const a = 0.13 * glow * k.close;
      r += (255 - r) * a;
      g += (178 - g) * a;
      b += (70 - b) * a;
    }
  }
  // The soft fog patch: a low breath cloud, a cheap smooth blob rather than
  // per-pixel noise, so the bay stays affordable even when it fills the lens.
  if (k.fogAmt > 0) {
    const fu = u - 0.38;
    const fv = v - 0.42;
    const fog = smoothstep(0.34, 0.02, fu * fu + fv * fv);
    if (fog > 0) {
      const a = 0.1 * fog * k.fogAmt * k.close;
      r += (214 - r) * a;
      g += (214 - g) * a;
      b += (210 - b) * a;
    }
  }
  // The transparent reflection, fading out over the last 0.55 m of the lens.
  if (k.fade > 0) {
    const diag = (u + v) * 0.5;
    const refl = Math.max(0, 1 - Math.abs(diag - 0.5) * 4.5);
    if (refl > 0) {
      const a = refl * k.fade * 0.16 * k.close;
      r += (235 - r) * a;
      g += (225 - g) * a;
      b += (205 - b) * a;
    }
  }
  // The corner ice: fine broken branching ferns at two opposite corners,
  // centres clear, gone with the whole layer at the gap.
  if (k.fern > 0) {
    const fern = fernIce(u, v);
    if (fern > 0) {
      const a = 0.45 * fern * k.fern * k.close;
      r += (210 - r) * a;
      g += (230 - g) * a;
      b += (244 - b) * a;
    }
  }
  d[i4] = r;
  d[i4 + 1] = g;
  d[i4 + 2] = b;
}

function drawBayGlass(layer, cam, t, cx) {
  // The lens gap to the opening plane: positive while the lens is outside.
  const gap = -HALF_W - cam.pos[2];
  // Every contribution carries this fade, which is exactly zero by the gap
  // where the near plane would otherwise cut the corners away in one step;
  // past the gap there is nothing left to draw and the pass costs nothing.
  const close = smoothstep(CLOSE_D0, CLOSE_D1, gap);
  if (close <= 0) return;
  const s = coachSway(cx, t);
  const x0 = cx - BAY_W / 2;
  const x1 = cx + BAY_W / 2;
  const y0 = BAY_Y - BAY_H / 2;
  const y1 = BAY_Y + BAY_H / 2;
  const z = -HALF_W;
  // The reflection is gone once the lens has covered the last 0.55 m of the
  // crossing; the amber light layer stands in for the compartment until the
  // lens is 1.6 m out; smoothsteps throughout, so nothing pops.
  const k = {
    t,
    rim: mix(RIM_MIN, RIM_MAX * 0.8, smoothstep(14, 29, t)),
    glowAmt: smoothstep(20, 24, t),
    fogAmt: smoothstep(18, 23, t),
    fade: 1 - smoothstep(-2.15, -1.6, cam.pos[2]),
    amber: smoothstep(AMBER_IN0, AMBER_IN1, t) * smoothstep(AMBER_D0, AMBER_D1, gap),
    fern: 1 - smoothstep(FERN_D0, FERN_D1, gap),
    close,
  };
  const corners = [
    [x0, y0, z],
    [x1, y0, z],
    [x1, y1, z],
    [x0, y1, z],
  ].map((p) => swayPoint(p, s));
  // The bay's wall-local frame, so the frost is anchored to the aperture and
  // not to the projected box.
  const q = quadFrame(corners[0], corners[1], corners[3]);
  if (!q) return;
  // Project; if any corner is behind the lens the aperture is not being
  // looked through any more and there is nothing to project.
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of corners) {
    const pr = project(cam, p);
    if (!pr) return;
    if (pr.x < minX) minX = pr.x;
    if (pr.x > maxX) maxX = pr.x;
    if (pr.y < minY) minY = pr.y;
    if (pr.y > maxY) maxY = pr.y;
  }
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  if (spanX <= 0 || spanY <= 0) return;
  const w = cam.width;
  const h = cam.height;
  const bx0 = Math.max(0, Math.floor(minX));
  const bx1 = Math.min(w - 1, Math.ceil(maxX));
  const by0 = Math.max(0, Math.floor(minY));
  const by1 = Math.min(h - 1, Math.ceil(maxY));
  if (bx0 > bx1 || by0 > by1) return;
  const d = layer.data;
  for (let yy = by0; yy <= by1; yy++) {
    const row = yy * w;
    for (let xx = bx0; xx <= bx1; xx++) {
      // The ray-plane intersection gives the true wall-local point; pixels off
      // the aperture (u or v outside 0..1) are rejected, so the glass stays on
      // the opening instead of the whole bounding box.
      const uv = quadUV(cam, q, xx + 0.5, yy + 0.5);
      if (!uv) continue;
      shadeBay(d, (row + xx) * 4, uv[0], uv[1], k);
    }
  }
}

// The whole glass pass. Drawn into the 2x layer straight after the train and
// cabin and before the near truss, so the truss still occludes the glass. The
// panes are shaded whenever they are visible; the bay overlay only from
// outside, where the open aperture is still being looked through.
export function drawGlass(layer, cam, faces, ids, t) {
  const cx = coachX(t);
  drawPaneGlass(layer, cam, faces, ids, t);
  if (!lensInside(cam, cx)) {
    drawBayGlass(layer, cam, t, cx);
  }
}