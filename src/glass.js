// The glass pass: frost, breath fog and soft moving reflections on the
// visible window glass, and a transparent crossing effect on the open entry
// bay. Everything is bounded to the glass's own on-screen region and is
// skipped entirely when no pane projects, so the pass costs nothing on a
// frame without glass. Wall-local coordinates keep the detail stable on the
// swaying coach instead of crawling with the lens. The per-pixel helpers write
// straight into the layer and take their time-dependent constants already
// hoisted, so a frame pays for the glass it actually shows. No Node imports;
// browser-safe. No Math.random.

import { project } from './camera.js';
import { smoothstep, mix } from './mathutil.js';
import { vnoise } from './noise.js';
import { coachX } from './timeline.js';
import { coachSway, swayPoint } from './sway.js';
import { sub, cross, dot, normalize } from './vec3.js';

// The entry bay and the night panes, in world metres — the same numbers
// train.js and cabin.js build them with, so the glass sits on the real glass.
const BAY_W = 1.48;
const BAY_H = 1.28;
const BAY_Y = 34.4;
const HALF_W = 1.6;
// The bay overlay is an outside-only effect that only matters once the lens is
// closing on the coach; before this it is skipped entirely.
const BAY_T0 = 18;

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
// null when the pixel is not on the glass. The ray direction is built inline
// (unnormalised is fine: the intersection point is the same) so the per-pixel
// path allocates nothing but the returned pair.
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
  return [u, v];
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
  };
  const d = layer.data;
  const w = cam.width;
  const h = cam.height;
  for (let fi = 0; fi < faces.length; fi++) {
    const face = faces[fi];
    if (!face.night) continue;
    const id = fi + 1;
    // The pane's wall-local frame, so the frost is anchored to the glass and
    // not to the projected box. A pane whose corners are not a quad is out.
    const pts = face.pts;
    if (pts.length < 4) continue;
    const q = quadFrame(pts[0], pts[1], pts[3]);
    if (!q) continue;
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
        if (ids[row + xx] !== id) continue;
        const uv = quadUV(cam, q, xx + 0.5, yy + 0.5);
        if (!uv) continue;
        shadePane(d, (row + xx) * 4, uv[0], uv[1], k);
      }
    }
  }
}

// --- the open bay ---
// The selected opening has no pane geometry, so from outside the lens the
// glass is projected over the view through the aperture: a transparent
// reflection and an amber inner glow, frost around the exact edges and a soft
// fog patch. The reflection fades to zero across the last 0.55 m of the
// crossing. Wall-local (u, v) again, so the frost follows the swayed frame.
// `k` carries the time-dependent constants hoisted once per frame.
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
    const a = 0.45 * frost;
    r += (224 - r) * a;
    g += (231 - g) * a;
    b += (238 - b) * a;
  }
  // The amber inner glow: the warm compartment bleeding out through the glass,
  // strongest towards the middle of the aperture.
  if (k.glowAmt > 0) {
    const glow = smoothstep(0.0, 0.5, edge) * k.glowAmt;
    if (glow > 0) {
      const a = 0.13 * glow;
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
      const a = 0.1 * fog * k.fogAmt;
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
      const a = refl * k.fade * 0.16;
      r += (235 - r) * a;
      g += (225 - g) * a;
      b += (205 - b) * a;
    }
  }
  d[i4] = r;
  d[i4 + 1] = g;
  d[i4 + 2] = b;
}

function drawBayGlass(layer, cam, t, cx) {
  // Skip the bay entirely before the lens is closing on the coach.
  if (t < BAY_T0) return;
  const s = coachSway(cx, t);
  const x0 = cx - BAY_W / 2;
  const x1 = cx + BAY_W / 2;
  const y0 = BAY_Y - BAY_H / 2;
  const y1 = BAY_Y + BAY_H / 2;
  const z = -HALF_W;
  // The reflection is gone once the lens has covered the last 0.55 m of the
  // crossing; smoothstep, so nothing pops.
  const k = {
    t,
    rim: mix(RIM_MIN, RIM_MAX * 0.8, smoothstep(14, 29, t)),
    glowAmt: smoothstep(20, 24, t),
    fogAmt: smoothstep(18, 23, t),
    fade: 1 - smoothstep(-2.15, -1.6, cam.pos[2]),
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