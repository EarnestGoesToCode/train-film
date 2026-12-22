// src/fabric.js — per-pixel material shading for the rounded cabin faces.
// A pure function of the lit RGB (0-255), the local y,z relative to the
// panel centre, the half extents, the camera depth and a material name.
// No randomness, no state: cheap trig and polynomials only, so the same
// inputs always give the same pixels.

// Smooth 0..1 ramp.
function smooth(a) {
  return a <= 0 ? 0 : a >= 1 ? 1 : a * a * (3 - 2 * a);
}

function clamp255(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

// The teal seat panel: five pillowy vertical channels 0.14 m wide with a
// bright shoulder, a soft shadow at each seam, gentle top-light, a dark
// soft shadow under the grab bar (top edge) and above the pocket, plus a
// subtle deterministic textile grain that fades with depth.
function panel(rgb, y, z, hy, hz, depth) {
  let [r, g, b] = rgb;
  // Pillow channels: m runs -1..1 across each 0.14 m channel.
  const u = (z + hz) / 0.14;
  const m = 2 * (u - Math.floor(u)) - 1;
  const am = Math.abs(m);
  const shoulder = 1 - m * m; // bright crown of the pillow
  const seam = smooth((am - 0.68) / 0.32); // dark valley at each seam
  const lift = 12 * shoulder;
  r += lift;
  g += lift;
  b += lift * 0.6;
  const dark = 0.17 * seam;
  r *= 1 - dark;
  g *= 1 - dark;
  b *= 1 - dark;
  // Soft shadow under the grab bar, hugging the top edge.
  const kb = 0.15 * smooth((y - (hy - 0.07)) / 0.07);
  r *= 1 - kb;
  g *= 1 - kb;
  b *= 1 - kb;
  // Soft shadow on the panel just above the magazine pocket.
  const kp = 0.12 * smooth(1 - (y + 0.375 * hy) / 0.06);
  r *= 1 - kp;
  g *= 1 - kp;
  b *= 1 - kp;
  // Textile grain: +-3 at the camera, fading with depth.
  const gr =
    (3 / (1 + 0.12 * (depth || 0))) *
    Math.sin(y * 91.7 + z * 47.3) *
    Math.cos(z * 131.1 - y * 23.9);
  r += gr;
  g += gr;
  b += gr * 0.8;
  return [r, g, b];
}

// The narrow brass tube: a polished horizontal reflection gradient with a
// thin bright upper glint, a rich gold centre and a darker base.
function brass(rgb, y, z, hy, hz, depth) {
  const [r0, g0, b0] = rgb;
  const t = (y / hy + 1) / 2; // 0 at the base, 1 at the top
  const body = 0.84 + 0.18 * Math.sin(Math.PI * t); // rich gold centre
  const refl = 1 + 0.05 * Math.sin(z * 8.2 + 0.9); // horizontal reflection
  const k = body * refl;
  let r = r0 * k;
  let g = g0 * k;
  let b = b0 * k;
  // Thin bright glint near the top of the tube.
  const gl = 0.4 * Math.exp(-Math.pow((t - 0.86) / 0.055, 2));
  r += (255 - r) * gl * 0.85;
  g += (255 - g) * gl * 0.8;
  b += (255 - b) * gl * 0.55;
  return [r, g, b];
}

// The ivory cover: slight soft folds, a wide gentle wave.
function ivory(rgb, y, z, hy, hz, depth) {
  const fold = 1 + 0.035 * Math.sin(z * 14.5 + 2.1 * Math.sin(y * 6.3));
  return [rgb[0] * fold, rgb[1] * fold, rgb[2] * fold];
}

// Shade one lit pixel of a rounded face. y, z are local to the panel
// centre; hy, hz are the half extents; depth is the camera depth; material
// is 'panel' (teal seat panel), 'brass' (grab tube) or 'ivory' (cover).
export function fabricShade(rgb, y, z, hy, hz, depth, material) {
  let [r, g, b] = rgb;
  // Gentle top-light: the upper part of every face catches more light.
  const top = 1 + 0.06 * Math.max(-1, Math.min(1, y / hy));
  r *= top;
  g *= top;
  b *= top;
  // Soft contact shadow in the last few centimetres around the edges. The
  // strength stays low so the bevel highlight still reads on top of it.
  const w = Math.min(0.04, 0.6 * Math.min(hy, hz));
  const d = Math.min(hy - Math.abs(y), hz - Math.abs(z));
  if (d < w) {
    const k = 0.1 * Math.pow(1 - Math.max(0, d) / w, 2);
    r *= 1 - k;
    g *= 1 - k;
    b *= 1 - k;
  }
  if (material === 'panel') {
    [r, g, b] = panel([r, g, b], y, z, hy, hz, depth);
  } else if (material === 'brass') {
    [r, g, b] = brass([r, g, b], y, z, hy, hz, depth);
  } else if (material === 'ivory') {
    [r, g, b] = ivory([r, g, b], y, z, hy, hz, depth);
  }
  return [clamp255(r), clamp255(g), clamp255(b)];
}