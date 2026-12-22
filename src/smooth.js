// Perspective-correct smooth shading for faces that carry per-point normals.
// A smooth face is { pts, normals, ... }: normals[i] is the unit world normal
// at pts[i]. The face is clipped against the near plane with its attributes,
// fan-triangulated, and rasterised with 1/z, world position and normal
// interpolated perspective-correctly at pixel centres. The shading callback is
// the existing shade(face, normal, position, depth); an optional face.surface
// (rgb, position, normal, depth, cam) may then return the final RGB.
// Opaque faces with depthTest true resolve overlap through a reusable
// per-pixel z-buffer handed in by the caller. No Node imports; browser-safe.

import { worldToCamera } from './camera.js';

// One vertex of a smooth face in camera space, attributes following the
// projection: [xc, yc, zc, wx, wy, wz, nx, ny, nz].
export function smoothAttributes(cam, face) {
  const pts = face.pts;
  const nrm = face.normals;
  const out = new Array(pts.length);
  for (let i = 0; i < pts.length; i++) {
    const c = worldToCamera(cam, pts[i]);
    const p = pts[i];
    const n = nrm[i];
    out[i] = [c[0], c[1], c[2], p[0], p[1], p[2], n[0], n[1], n[2]];
  }
  return out;
}

// Sutherland-Hodgman clip of camera-space attribute vertices against
// z >= near. Position and normal interpolate linearly along a clip edge
// (worldToCamera is affine), z is exact at the crossing.
export function clipNearAttrs(pts, near) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const cur = pts[i];
    const nxt = pts[(i + 1) % n];
    const curIn = cur[2] >= near;
    const nxtIn = nxt[2] >= near;
    if (curIn) out.push(cur);
    if (curIn !== nxtIn) {
      const t = (near - cur[2]) / (nxt[2] - cur[2]);
      const v = new Array(9);
      for (let k = 0; k < 9; k++) v[k] = cur[k] + (nxt[k] - cur[k]) * t;
      v[2] = near;
      out.push(v);
    }
  }
  return out;
}

// The reusable per-pixel z-buffer. One allocation is kept per buffer size and
// refilled with +Infinity on every acquire, so a drawFaces call starts with an
// empty depth map without allocating again.
let zbufCache = { width: -1, height: -1, z: null };
export function acquireZbuf(width, height) {
  if (zbufCache.width !== width || zbufCache.height !== height) {
    zbufCache = { width, height, z: new Float32Array(width * height) };
  }
  zbufCache.z.fill(Infinity);
  return zbufCache.z;
}

// Scratch vectors handed to shade and surface. They are refilled per pixel and
// must not be retained by the callback: interpolation itself is scalar, so no
// other array is allocated per pixel.
const SCRATCH_POS = [0, 0, 0];
const SCRATCH_NRM = [0, 0, 0];

// Draws one already-clipped smooth face (from clipNearAttrs) with per-pixel
// shading. `shade` is the usual shade(face, normal, position, depth); when the
// face carries `surface` it is called as surface(rgb, position, normal, depth,
// cam) and its return value is what gets written. `ids`/`id` tag painted
// pixels; `zbuf`, when given, depth-tests and depth-writes each pixel.
export function drawSmoothFace(buf, cam, face, clipped, shade, ids, id, zbuf) {
  const n = clipped.length;
  if (n < 3) return;
  const halfW = cam.width / 2;
  const halfH = cam.height / 2;
  const focal = cam.focal;
  const vx = new Array(n);
  const vy = new Array(n);
  const iv = new Array(n);
  const wx = new Array(n);
  const wy = new Array(n);
  const wz = new Array(n);
  const nx = new Array(n);
  const ny = new Array(n);
  const nz = new Array(n);
  for (let i = 0; i < n; i++) {
    const c = clipped[i];
    vx[i] = halfW + (focal * c[0]) / c[2];
    vy[i] = halfH - (focal * c[1]) / c[2];
    iv[i] = 1 / c[2];
    wx[i] = c[3];
    wy[i] = c[4];
    wz[i] = c[5];
    nx[i] = c[6];
    ny[i] = c[7];
    nz[i] = c[8];
  }
  // Convex face: a fan from the first vertex.
  for (let k = 1; k + 1 < n; k++) {
    rasterTri(
      buf, cam, face, shade, ids, id, zbuf,
      vx[0], vy[0], iv[0], wx[0], wy[0], wz[0], nx[0], ny[0], nz[0],
      vx[k], vy[k], iv[k], wx[k], wy[k], wz[k], nx[k], ny[k], nz[k],
      vx[k + 1], vy[k + 1], iv[k + 1], wx[k + 1], wy[k + 1], wz[k + 1],
      nx[k + 1], ny[k + 1], nz[k + 1],
    );
  }
}

// One smooth triangle, rasterised at pixel centres. Every interpolated value
// is perspective-correct: the screen-space barycentrics are weighted by 1/z
// before 1/z, world position and normal are divided back out, and the normal
// is renormalised. The depth test runs before any shading, so occluded pixels
// cost nothing.
function rasterTri(
  buf, cam, face, shade, ids, id, zbuf,
  ax, ay, aiv, awx, awy, awz, anx, any, anz,
  bx, by, biv, bwx, bwy, bwz, bnx, bny, bnz,
  cx, cy, civ, cwx, cwy, cwz, cnx, cny, cnz,
) {
  const e0x = cx - bx;
  const e0y = cy - by;
  const e1x = ax - cx;
  const e1y = ay - cy;
  const e2x = bx - ax;
  const e2y = by - ay;
  const area = e0x * (ay - by) - e0y * (ax - bx);
  if (area === 0) return; // degenerate on screen
  const s = area >= 0 ? 1 : -1;
  const invArea = 1 / area;

  let x0 = Math.min(ax, bx, cx);
  let x1 = Math.max(ax, bx, cx);
  let y0 = Math.min(ay, by, cy);
  let y1 = Math.max(ay, by, cy);
  x0 = Math.max(0, Math.floor(x0));
  x1 = Math.min(buf.width - 1, Math.ceil(x1));
  y0 = Math.max(0, Math.floor(y0));
  y1 = Math.min(buf.height - 1, Math.ceil(y1));
  if (x0 > x1 || y0 > y1) return;

  const d = buf.data;
  const width = buf.width;
  const alpha = face.alpha == null ? 1 : face.alpha;
  const blend = alpha < 1;
  const inv = blend ? 1 - alpha : 0;
  const useIds = ids !== null;
  const surface = face.surface || null;

  for (let py = y0; py <= y1; py++) {
    const yc = py + 0.5;
    const row = py * width;
    for (let px = x0; px <= x1; px++) {
      const xc = px + 0.5;
      // Barycentrics, half-open on the left of each edge so shared edges are
      // filled exactly once like fillPolygon.
      const w0 = e0x * (yc - by) - e0y * (xc - bx);
      if (w0 * s < 0) continue;
      const w1 = e1x * (yc - cy) - e1y * (xc - cx);
      if (w1 * s < 0) continue;
      const w2 = e2x * (yc - ay) - e2y * (xc - ax);
      if (w2 * s < 0) continue;
      const l0 = w0 * invArea;
      const l1 = w1 * invArea;
      const l2 = w2 * invArea;
      const q0 = l0 * aiv;
      const q1 = l1 * biv;
      const q2 = l2 * civ;
      const D = q0 + q1 + q2;
      if (D <= 0) continue;
      // The perspective-correct camera depth: with q_i = l_i/z_i, the world
      // point sum(q_i P_i)/D has z = sum(l_i)/D = 1/D, the screen-space
      // barycentrics summing to 1.
      const depth = 1 / D;
      const idx = row + px;
      if (zbuf !== null) {
        if (zbuf[idx] <= depth) continue;
        zbuf[idx] = depth;
      }
      const iw = 1 / D;
      const pX = (q0 * awx + q1 * bwx + q2 * cwx) * iw;
      const pY = (q0 * awy + q1 * bwy + q2 * cwy) * iw;
      const pZ = (q0 * awz + q1 * bwz + q2 * cwz) * iw;
      let nX = (q0 * anx + q1 * bnx + q2 * cnx) * iw;
      let nY = (q0 * any + q1 * bny + q2 * cny) * iw;
      let nZ = (q0 * anz + q1 * bnz + q2 * cnz) * iw;
      const nl = Math.hypot(nX, nY, nZ);
      if (nl > 0) {
        nX /= nl;
        nY /= nl;
        nZ /= nl;
      }
      SCRATCH_POS[0] = pX;
      SCRATCH_POS[1] = pY;
      SCRATCH_POS[2] = pZ;
      SCRATCH_NRM[0] = nX;
      SCRATCH_NRM[1] = nY;
      SCRATCH_NRM[2] = nZ;
      let rgb;
      if (shade) {
        rgb = shade(face, SCRATCH_NRM, SCRATCH_POS, depth);
        if (surface) rgb = surface(rgb, SCRATCH_POS, SCRATCH_NRM, depth, cam);
      } else {
        rgb = face.colour;
        if (surface) rgb = surface(rgb, SCRATCH_POS, SCRATCH_NRM, depth, cam);
      }
      const i = idx * 4;
      if (blend) {
        d[i] = rgb[0] * alpha + d[i] * inv;
        d[i + 1] = rgb[1] * alpha + d[i + 1] * inv;
        d[i + 2] = rgb[2] * alpha + d[i + 2] * inv;
      } else {
        d[i] = rgb[0];
        d[i + 1] = rgb[1];
        d[i + 2] = rgb[2];
      }
      d[i + 3] = 255;
      if (useIds) ids[idx] = id;
    }
  }
}