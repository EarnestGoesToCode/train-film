// The film's timeline: for any frame — fractional allowed — this says where
// the camera is and how far through the film we are. Every function works in
// seconds or in normalized progress, never in a hardcoded frame number.
// No Node imports; browser-safe.

import { createCamera } from './camera.js';
import { clamp, mix, smoothstep } from './mathutil.js';
import { FPS, FRAMES } from './film.js';

// Seconds since the start of the film for a given frame.
export function timeAt(frame) {
  return frame / FPS;
}

// The film's one "how far through are we" number: 0 at frame 0, 1 at the
// last frame, rising smoothly and never decreasing. Derived from FRAMES.
export function progressAt(frame) {
  return clamp(frame / (FRAMES - 1), 0, 1);
}

// The drone move of the BRIEF, one continuous path with no cuts: start high
// and far over the valley, end low and close beside the train. The easing is
// a smoothstep, so the camera never jerks: it leaves and arrives at rest and
// its speed is continuous. Fractional frames are fine — the path is one
// continuous function of `frame`.
const START_POS = [-120, 180, -420];
const START_TARGET = [0, 40, 0];
const END_POS = [18, 26, -36];
const END_TARGET = [26, 24, 6];

export function cameraAt(frame, width = 1280, height = 720) {
  const e = smoothstep(0, 1, progressAt(frame));
  return createCamera({
    pos: [
      mix(START_POS[0], END_POS[0], e),
      mix(START_POS[1], END_POS[1], e),
      mix(START_POS[2], END_POS[2], e),
    ],
    target: [
      mix(START_TARGET[0], END_TARGET[0], e),
      mix(START_TARGET[1], END_TARGET[1], e),
      mix(START_TARGET[2], END_TARGET[2], e),
    ],
    width,
    height,
  });
}