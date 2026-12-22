// src/rounded.js — rounded convex silhouettes for the carriage interior.
// One rounded rectangle per face: convex YZ polygon at a fixed X, 4 arc
// segments per corner, wound outward (-X normal). An optional
// face.surface(rgb, pos, normal, depth, cam) callback adds a soft bevel
// highlight and a dark seam near the boundary over ~0.025 m, computed by
// distance to the edges in local YZ. face.normals is supplied so a smooth
// renderer can use it; the face still carries a plain color for the
// standard flat renderer.

import { fabricShade } from './fabric.js';

const SEG = 4; // arc samples per 90 degrees

function arc(cy, cz, r, a0, a1, seg) {
  const out = [];
  // Sample both endpoints (seg chords per corner). The last point of one arc
  // and the first of the next are the two tangents of the straight edge that
  // joins them, so the flat sides fall out as ordinary polygon edges.
  for (let i = 0; i <= seg; i++) {
    const a = a0 + ((a1 - a0) * i) / seg;
    out.push([cy + r * Math.sin(a), cz + r * Math.cos(a)]);
  }
  return out;
}

// Signed distance from (y,z) to the rounded-rect boundary; negative inside.
export function edgeDist(y, z, o) {
  const qx = Math.abs(y - o.cy) - (o.hy - o.r);
  const qz = Math.abs(z - o.cz) - (o.hz - o.r);
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) +
    Math.min(Math.max(qx, qz), 0) -
    o.r
  );
}

// Bevel highlight plus a narrow dark seam, fading over w meters inward.
export function bevelShade(rgb, pos, o) {
  const d = -edgeDist(pos[1], pos[2], o); // distance to boundary, inside positive
  const w = o.w || 0.025;
  if (d >= w) return rgb;
  const top = rgb.some((c) => c > 1) ? 255 : 1;
  const t = Math.max(0, d) / w;
  let [r, g, b] = rgb;
  const hi = (1 - t) * (1 - t) * (o.hi == null ? 0.45 : o.hi);
  r += (top - r) * hi * 0.9;
  g += (top - g) * hi * 0.82;
  b += (top - b) * hi * 0.6;
  const seam = Math.max(0, 1 - d / (w * 0.22)) * (o.lo == null ? 0.5 : o.lo);
  r *= 1 - seam;
  g *= 1 - seam;
  b *= 1 - seam;
  return [r, g, b];
}

// One rounded convex face at fixed X.
// o: { x, cy, cz, hy, hz, r, colour, warm?, layer?, bias?, seg?, w?, hi?, lo?, bevel? }
export function roundedFace(o) {
  const r = Math.max(1e-4, Math.min(o.r, o.hy, o.hz));
  const seg = o.seg || SEG;
  const p = [];
  p.push(...arc(o.cy - o.hy + r, o.cz + o.hz - r, r, -Math.PI / 2, 0, seg));
  p.push(...arc(o.cy + o.hy - r, o.cz + o.hz - r, r, 0, Math.PI / 2, seg));
  p.push(...arc(o.cy + o.hy - r, o.cz - o.hz + r, r, Math.PI / 2, Math.PI, seg));
  p.push(...arc(o.cy - o.hy + r, o.cz - o.hz + r, r, Math.PI, 1.5 * Math.PI, seg));
  // Dedupe: when r reaches min(hy, hz) adjacent arcs share a centre and
  // repeat a junction point, which would make a degenerate edge.
  const pts = [];
  for (const [y, z] of p) {
    const last = pts[pts.length - 1];
    if (!last || Math.abs(last[1] - y) > 1e-9 || Math.abs(last[2] - z) > 1e-9) {
      pts.push([o.x, y, z]);
    }
  }
  const face = { pts, colour: o.colour, normals: pts.map(() => [-1, 0, 0]), rounded: true };
  if (o.warm) face.warm = true;
  if (o.layer !== undefined) face.layer = o.layer;
  if (o.bias !== undefined) face.bias = o.bias;
  if (o.material !== undefined) face.material = o.material;
  if (o.bevel !== false) {
    const rect = { cy: o.cy, cz: o.cz, hy: o.hy, hz: o.hz, r, w: o.w || 0.025 };
    face.surface = (rgb, pos, normal, depth) => {
      // The fabric material first, then the bevel edge highlight on top, so
      // the piping-style highlight survives the material's soft shading.
      const lit = o.material
        ? fabricShade(rgb, pos[1] - o.cy, pos[2] - o.cz, o.hy, o.hz, depth, o.material)
        : rgb;
      return bevelShade(lit, pos, rect);
    };
  }
  return face;
}