// Atmospheric haze: distant things fade into the haze colour.
// No Node imports; browser-safe.

import { mixColor } from './color.js';

// 0 at distance 0, towards 1 far away. Negative distance counts as 0.
export function hazeFactor(distance, density) {
  if (distance <= 0) distance = 0;
  return 1 - Math.exp(-distance * density);
}

export function applyHaze(colour, distance, hazeColour, density) {
  return mixColor(colour, hazeColour, hazeFactor(distance, density));
}