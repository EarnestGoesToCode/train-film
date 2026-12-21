// The per-frame environment: the one settings object every later pass reads,
// in one call. Nothing here changes over the film yet (a fixed night, a fixed
// moon), so whatever does not change is built once at module load and the
// very same object is handed out every frame. No Node imports; browser-safe.

import { MOON_DIR } from './sky.js';
import { progressAt, timeAt } from './timeline.js';

// The sky pass's settings. Built once: the sky does not change yet.
const SKY = Object.freeze({
  moonDir: MOON_DIR,
});

// The argument for makeShade in src/lighting.js: the scene is lit by the
// moon, a cold key from MOON_DIR, over a dark blue sky fill, with haze.
// Built once at module load; it does not change over the film yet.
const SHADE = Object.freeze({
  sunDir: MOON_DIR,
  sunColour: [150, 170, 210],
  sunStrength: 0.55,
  skyTop: [36, 46, 74], // dark blue sky fill, from above
  seaBounce: [12, 16, 26], // a dim light from below
  haze: [18, 26, 46], // the horizon colour, what distance fades into
  hazeDensity: 0.001,
  lights: {},
  points: [],
});

// envAt(frame) -> { progress, t, moonDir, sky, shade }.
//   progress: the film's one "how far through are we" number, from progressAt.
//   t:        seconds since the start, from timeAt.
//   moonDir:  the moon's direction (the very MOON_DIR vector).
//   sky:      the sky pass's settings.
//   shade:    the argument for makeShade, lit by the moon.
export function envAt(frame) {
  return {
    progress: progressAt(frame),
    t: timeAt(frame),
    moonDir: MOON_DIR,
    sky: SKY,
    shade: SHADE,
  };
}