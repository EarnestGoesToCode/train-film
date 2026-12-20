// Shading by light direction, haze on the models, glowing windows.
// No Node imports; browser-safe. No Math.random.

import { mix, clamp } from './mathutil.js';
import { dot, sub, length } from './vec3.js';

// makeShade(env) returns shade(face, normal, centre, depth) -> [r, g, b]
// (0..255) for drawFaces. env = { sunDir, sunColour, sunStrength, skyTop,
// seaBounce, haze, hazeDensity, lights, points }: sunDir a normalized world
// vector towards the sun, skyTop the light arriving from above, seaBounce a
// dim light from below, lights like { lamp: 0..1, house0: 0..1, ... } (missing
// keys count as 0), points an array of { pos, colour, strength, radius }
// point lights (may be empty or missing).
export function makeShade(env) {
  const sunDir = env.sunDir;
  const sunColour = env.sunColour;
  const sunStrength = env.sunStrength;
  const skyTop = env.skyTop;
  const seaBounce = env.seaBounce;
  const haze = env.haze;
  const hazeDensity = env.hazeDensity;
  const lights = env.lights || {};
  const points = env.points || [];

  return function shade(face, normal, centre, depth) {
    // 1. Hemisphere: sky light from above, dim sea bounce from below.
    const hemi = 0.5 + 0.5 * normal[1];
    let r = mix(seaBounce[0], skyTop[0], hemi);
    let g = mix(seaBounce[1], skyTop[1], hemi);
    let b = mix(seaBounce[2], skyTop[2], hemi);

    // 2. Sun with wrap: the low sun lights a broad side.
    if (sunStrength > 0) {
      const w = Math.max(0, (dot(normal, sunDir) + 0.5) / 1.5);
      const s = sunStrength * w * w;
      r += sunColour[0] * s;
      g += sunColour[1] * s;
      b += sunColour[2] * s;
    }

    // 3. Point lights.
    for (const p of points) {
      const L = sub(p.pos, centre);
      const d = length(L);
      if (d === 0) continue;
      const facing = Math.max(
        0,
        (L[0] * normal[0] + L[1] * normal[1] + L[2] * normal[2]) / d,
      );
      const q = d / p.radius;
      const add = (p.strength * facing) / (1 + q * q);
      r += p.colour[0] * add;
      g += p.colour[1] * add;
      b += p.colour[2] * add;
    }

    // Lit colour, clamped to 0..255.
    let lr = clamp((face.colour[0] * r) / 255, 0, 255);
    let lg = clamp((face.colour[1] * g) / 255, 0, 255);
    let lb = clamp((face.colour[2] * b) / 255, 0, 255);

    // Glow: tagged faces fade towards their glow colour as the light rises.
    const gAmt = face.light ? lights[face.light] : 0;
    const glowing = gAmt > 0;
    if (glowing) {
      lr = mix(lr, face.glowColour[0], gAmt);
      lg = mix(lg, face.glowColour[1], gAmt);
      lb = mix(lb, face.glowColour[2], gAmt);
    }

    // Haze last; glowing faces get only half of it so lit windows carry
    // through.
    const hf = 1 - Math.exp(-depth * hazeDensity);
    const h = glowing ? hf / 2 : hf;
    lr = mix(lr, haze[0], h);
    lg = mix(lg, haze[1], h);
    lb = mix(lb, haze[2], h);

    return [lr, lg, lb];
  };
}