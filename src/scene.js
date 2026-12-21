// Scene constants and per-frame drawing: the whole film frame in one call.
// Must also run in a browser, so no Node imports here. The rate and the length
// are imported from film.js, never copied.

import { createBuffer, clear } from './buffer.js';
import { cameraAt } from './timeline.js';
import { envAt } from './env.js';
import { drawSky } from './sky.js';
import { drawFaces } from './render3d.js';
import { makeShade } from './lighting.js';
import { clearLayer, compositeLayer, bloom, vignette } from './post.js';
import { FPS, FRAMES } from './film.js';

export const WIDTH = 1280;
export const HEIGHT = 720;
// Re-exported so render.js, the player and the contact sheet read the rate
// and the length from here; there is never a second copy of either number.
export { FPS, FRAMES };

// The models are empty for this ticket (no terrain, train or snow yet); the
// layer, the face ids and the shade are set up exactly as a later ticket will
// need them. Kept between calls; only re-created when the frame size changes,
// so nothing is allocated per frame that can be allocated once.
const FACES = [];
let layer = null;
let ids = null;

// The shade function for the current env.shade. env.shade does not change over
// the film yet, so this is built once and reused; it is rebuilt only if a
// later ticket makes env.shade a different object.
let shadeEnv = null;
let shadeFn = null;
function shadeFor(shade) {
  if (shade !== shadeEnv) {
    shadeEnv = shade;
    shadeFn = makeShade(shade);
  }
  return shadeFn;
}

// The base the sky and the models do not cover: a dark night ground, so every
// pixel is filled even before there is any terrain.
const BASE = [10, 13, 22];

// Draws one frame into buf. opts = { models = true, post = true }: each
// switches off a group of passes so tests can compare paths. `frame` may be
// fractional — the shutter renders each output frame at sub-frame times, so
// nothing here assumes an integer.
export function renderLayers(buf, frame, opts = {}) {
  const { models = true, post = true } = opts;

  // 0. The base, so no pixel is left with alpha 0.
  clear(buf, BASE[0], BASE[1], BASE[2]);

  // 1. The moving camera and the per-frame environment.
  const cam = cameraAt(frame, buf.width, buf.height);
  const env = envAt(frame);

  // 2. The sky.
  drawSky(buf, cam);

  // 3. The models, antialiased in a 2x layer and composited down. The face
  //    ids are cleared each frame and kept between calls, like the layer.
  if (models) {
    const lw = 2 * buf.width;
    const lh = 2 * buf.height;
    if (!layer || layer.width !== lw || layer.height !== lh) {
      layer = createBuffer(lw, lh);
      ids = new Uint16Array(lw * lh);
    }
    clearLayer(layer);
    const cam2 = cameraAt(frame, lw, lh);
    ids.fill(0);
    drawFaces(layer, cam2, FACES, shadeFor(env.shade), ids);
    compositeLayer(buf, layer, 2);
  }

  // 4. Bloom and vignette.
  if (post) {
    bloom(buf, { threshold: 215, radius: 24, amount: 0.42 });
    vignette(buf, 0.25);
  }
}

// The whole frame, everything on.
export function renderFrame(buf, frame) {
  renderLayers(buf, frame);
}