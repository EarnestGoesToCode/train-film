// Camera and perspective projection.
//
// Screen convention: x grows right, y grows DOWN, origin at the top-left pixel.
// World convention: metres, +x right, +y up, +z forward (left-handed), sea level y = 0.
// No Node imports; browser-safe.

import { sub, cross, dot, normalize, scale, add } from './vec3.js';
import { degToRad } from './mathutil.js';

// Builds a camera basis. `fov` is the VERTICAL field of view in degrees.
// Returns { pos, target, fov, width, height, near, focal, right, up, forward }.
export function createCamera({
  pos,
  target,
  up = [0, 1, 0],
  fov = 50,
  width = 1280,
  height = 720,
  near = 0.1,
}) {
  const forward = normalize(sub(target, pos));
  const right = normalize(cross(up, forward));
  const camUp = cross(forward, right);
  const focal = (height / 2) / Math.tan(degToRad(fov) / 2);
  return { pos, target, fov, width, height, near, focal, right, up: camUp, forward };
}

// World point -> camera space [xc, yc, zc]; zc is the depth in front of the camera.
export function worldToCamera(cam, p) {
  const d = sub(p, cam.pos);
  return [dot(d, cam.right), dot(d, cam.up), dot(d, cam.forward)];
}

// Projects a world point to a screen pixel { x, y, depth, scale },
// or null when the point is at or behind the near plane.
// Points outside the screen are still returned (not clipped).
export function project(cam, p) {
  const [xc, yc, zc] = worldToCamera(cam, p);
  if (zc <= cam.near) return null;
  return {
    x: cam.width / 2 + (cam.focal * xc) / zc,
    y: cam.height / 2 - (cam.focal * yc) / zc,
    depth: zc,
    scale: cam.focal / zc,
  };
}

// Normalized world direction of the ray from the camera through screen pixel (sx, sy).
export function screenRay(cam, sx, sy) {
  const dir = add(
    add(scale(cam.forward, cam.focal), scale(cam.right, sx - cam.width / 2)),
    scale(cam.up, cam.height / 2 - sy),
  );
  return normalize(dir);
}

// Screen y of the sea horizon (assumes no camera roll).
export function horizonY(cam) {
  return (
    cam.height / 2 +
    (cam.focal * cam.forward[1]) / Math.hypot(cam.forward[0], cam.forward[2])
  );
}