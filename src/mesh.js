// Mesh builders. A face is { pts: [[x, y, z], ...], colour: [r, g, b] }:
// flat, convex, 3 or 4 points. Every builder orders its points so that
// faceNormal (cross of the first two edges) points OUTWARD.
// No Node imports; browser-safe.

import { sub, cross, normalize } from './vec3.js';

export function faceNormal(face) {
  const [p0, p1, p2] = face.pts;
  return normalize(cross(sub(p1, p0), sub(p2, p0)));
}

export function faceCentre(face) {
  const pts = face.pts;
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of pts) {
    x += p[0];
    y += p[1];
    z += p[2];
  }
  const n = pts.length;
  return [x / n, y / n, z / n];
}

// Axis-aligned box from min = [x0, y0, z0] to max = [x1, y1, z1]. 6 faces.
export function box(min, max, colour) {
  const [x0, y0, z0] = min;
  const [x1, y1, z1] = max;
  return [
    { pts: [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], colour }, // +x
    { pts: [[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]], colour }, // -x
    { pts: [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], colour }, // +y
    { pts: [[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]], colour }, // -y
    { pts: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], colour }, // +z
    { pts: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], colour }, // -z
  ];
}

// Tapered round tower around the vertical line through centre = [x, z]:
// radius r0 at height y0, radius r1 at height y1, `sides` flat quads
// (triangles when r1 = 0, a cone). Top and bottom caps are triangle fans
// when caps is true; a cap whose radius is 0 is omitted (it is a point).
export function frustum(centre, y0, y1, r0, r1, sides, colour, caps = true) {
  const [cx, cz] = centre;
  const faces = [];
  const ring = (radius, y) => {
    const pts = [];
    for (let i = 0; i < sides; i++) {
      const a = (2 * Math.PI * i) / sides;
      pts.push([cx + radius * Math.cos(a), y, cz + radius * Math.sin(a)]);
    }
    return pts;
  };
  const bottom = ring(r0, y0);
  const top = ring(r1, y1);

  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    if (r1 === 0) {
      // Cone side: a triangle with the apex.
      faces.push({ pts: [bottom[i], [cx, y1, cz], bottom[j]], colour });
    } else {
      faces.push({ pts: [bottom[i], top[i], top[j], bottom[j]], colour });
    }
  }

  if (caps && r0 > 0) {
    const c = [cx, y0, cz];
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      faces.push({ pts: [c, bottom[i], bottom[j]], colour });
    }
  }
  if (caps && r1 > 0) {
    const c = [cx, y1, cz];
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      faces.push({ pts: [c, top[j], top[i]], colour });
    }
  }
  return faces;
}

// Pitched roof over the box footprint min..max (the eaves sit at max[1]):
// two sloped quads and two end triangles, ridge along the longer side,
// ridgeHeight metres above the eaves. 4 faces.
export function gableRoof(min, max, ridgeHeight, colour) {
  const [x0, , z0] = min;
  const [x1, y1, z1] = max;
  const base = y1;
  const rh = base + ridgeHeight;
  const faces = [];

  if (x1 - x0 >= z1 - z0) {
    // Ridge along x.
    const zm = (z0 + z1) / 2;
    faces.push({
      pts: [[x0, base, z0], [x0, rh, zm], [x1, rh, zm], [x1, base, z0]],
      colour,
    }); // slope facing -z
    faces.push({
      pts: [[x0, base, z1], [x1, base, z1], [x1, rh, zm], [x0, rh, zm]],
      colour,
    }); // slope facing +z
    faces.push({
      pts: [[x0, base, z0], [x0, base, z1], [x0, rh, zm]],
      colour,
    }); // gable at x0
    faces.push({
      pts: [[x1, base, z1], [x1, base, z0], [x1, rh, zm]],
      colour,
    }); // gable at x1
  } else {
    // Ridge along z.
    const xm = (x0 + x1) / 2;
    faces.push({
      pts: [[x0, base, z0], [x0, base, z1], [xm, rh, z1], [xm, rh, z0]],
      colour,
    }); // slope facing -x
    faces.push({
      pts: [[x1, base, z1], [x1, base, z0], [xm, rh, z0], [xm, rh, z1]],
      colour,
    }); // slope facing +x
    faces.push({
      pts: [[x1, base, z0], [x0, base, z0], [xm, rh, z0]],
      colour,
    }); // gable at z0
    faces.push({
      pts: [[x0, base, z1], [x1, base, z1], [xm, rh, z1]],
      colour,
    }); // gable at z1
  }
  return faces;
}