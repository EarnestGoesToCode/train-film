// Small scalar math helpers. No imports; browser-safe.

export function clamp(x, lo, hi) {
  return Math.min(hi, Math.max(lo, x));
}

export function mix(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function degToRad(d) {
  return (d * Math.PI) / 180;
}