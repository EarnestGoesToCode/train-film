// Scene constants and per-frame drawing: the whole film frame in one call.
// Must also run in a browser, so no Node imports here. The rate and the length
// are imported from film.js, never copied.

import { createBuffer, clear } from './buffer.js';
import { cameraAt, coachX, timeAt } from './timeline.js';
import { envAt } from './env.js';
import { drawSky } from './sky.js';
import { drawFaces } from './render3d.js';
import { makeShade } from './lighting.js';
import { clearLayer, compositeLayer, bloom, vignette } from './post.js';
import { trainFaces } from './train.js';
import { cabinFaces } from './cabin.js';
import { relightCabinFace } from './cabin-light.js';
import { coachSway, swayFace } from './sway.js';
import { faceCentre } from './mesh.js';
import { drawIce, valleyFaces, valleyShade } from './valley.js';
import {
  BRIDGE,
  bridgeFarFaces,
  bridgeNearFaces,
  bridgeShade,
  drawPierShadows,
} from './bridge.js';
import { smoothstep } from './mathutil.js';
import {
  tunnelFaces,
  tunnelShade,
  drawTunnelGlow,
  drawHeadlampBeam,
} from './tunnel.js';
import { drawSnow } from './snow.js';
import { drawGlass } from './glass.js';
import { FPS, FRAMES } from './film.js';

export const WIDTH = 1280;
export const HEIGHT = 720;
// Re-exported so render.js, the player and the contact sheet read the rate
// and the length from here; there is never a second copy of either number.
export { FPS, FRAMES };

// The train and the cabin move, so their faces are rebuilt each frame; the
// layer and the face ids are kept between calls and only re-created when the
// frame size changes, so nothing is allocated per frame that can be once.
let layer = null;
let ids = null;

// The base the sky and the models do not cover: a dark night ground, so every
// pixel is filled even before there is any terrain.
const BASE = [10, 13, 22];

// --- shading ---
// The outside is lit by the cold moon (env.shade); the cabin is lit warmly from
// within. The moon shade is cached (env.shade is a frozen constant so far); the
// warm shade is built once.
let moonEnv = null;
let moonShade = null;
function moonShadeFor(shade) {
  if (shade !== moonEnv) {
    moonEnv = shade;
    moonShade = makeShade(shade);
  }
  return moonShade;
}

// The train's own cold enamel shade: the moon's key over a near-white fill,
// so the midnight blue body reads its true colour on the near wall of every
// coach — selected coach included, never warm from the cabin volume. Built
// once, like the moon shade.
let trainEnv = null;
let trainShade = null;
function trainShadeFor(shade) {
  if (shade !== trainEnv) {
    trainEnv = shade;
    trainShade = makeShade(
      Object.freeze({
        sunDir: shade.sunDir,
        sunColour: [150, 170, 210],
        sunStrength: 0.15,
        skyTop: [250, 252, 255],
        seaBounce: [238, 242, 247],
        haze: [18, 26, 46],
        hazeDensity: 0.001,
        lights: {},
        points: [],
      }),
    );
  }
  return trainShade;
}

const WARM_ENV = Object.freeze({
  sunDir: [0, 1, 0],
  sunColour: [255, 214, 160],
  sunStrength: 0.5,
  skyTop: [230, 196, 150],
  seaBounce: [140, 112, 84],
  haze: [30, 26, 30],
  hazeDensity: 0.0004,
  lights: {},
  points: [],
});
let warmShade = null;
function warmShadeFor() {
  if (!warmShade) warmShade = makeShade(WARM_ENV);
  return warmShade;
}

// The shade for one frame. Emissive and night faces give their colour straight
// (they are lights or dark glass); train faces, tagged `exterior`, get the one
// cold enamel shade whatever their position; faces inside the cabin volume —
// tagged or not — get the warm interior light; everything else gets the cold
// moon shade.
function shadeFor(env, t) {
  const moon = moonShadeFor(env.shade);
  const train = trainShadeFor(env.shade);
  const warm = warmShadeFor();
  const cx = coachX(t);
  return function shade(face, normal, centre, depth) {
    if (face.emissive || face.night) return face.colour;
    if (face.exterior) return train(face, normal, centre, depth);
    const inside =
      centre[0] >= cx - 10.2 && centre[0] <= cx + 10.2 &&
      centre[1] >= 32.9 && centre[1] <= 35.9 &&
      centre[2] >= -1.62 && centre[2] <= 1.62;
    if (inside || face.warm) return warm(face, normal, centre, depth);
    return moon(face, normal, centre, depth);
  };
}

// --- exposure ramp ---
// From 23 s to 27 s the frame's colour temperature warms from cold blue to
// amber as the camera goes through the window. Smoothstep, so no hard switch.
// The lift is weighted by how lit each pixel already is, so near-black pixels
// — the tunnel-dark windows — stay black instead of being lifted.
function exposureRamp(buf, t) {
  const warmAmt = smoothstep(23, 27, t);
  if (warmAmt <= 0) return;
  const liftR = 0.1 * warmAmt;
  const liftG = 0.05 * warmAmt;
  const dropB = 0.12 * warmAmt;
  const d = buf.data;
  for (let i = 0; i < d.length; i += 4) {
    const m = Math.max(d[i], d[i + 1], d[i + 2]);
    const w = smoothstep(10, 48, m);
    if (w <= 0) continue;
    d[i] += (255 - d[i]) * liftR * w;
    d[i + 1] += (255 - d[i + 1]) * liftG * w;
    d[i + 2] *= 1 - dropB * w;
  }
}

// The train and the cabin at time t, with the selected coach's sway applied
// to the shell and the contents together: one gentle roll about the x axis
// through [coachX(t), 34.4, 0] and a vertical lift, so the whole carriage
// reads as one place on its bogies. The engine and the other coaches keep
// their course. The camera path is untouched.
export function sceneFaces(t, inside) {
  const cx = coachX(t);
  const s = coachSway(cx, t);
  const train = [];
  for (const f of trainFaces(t)) {
    const c = faceCentre(f);
    train.push(Math.abs(c[0] - cx) <= 10.5 ? swayFace(f, s) : f);
  }
  const cabin = [];
  for (const f of cabinFaces(t, inside)) {
    relightCabinFace(f, cx, t);
    cabin.push(swayFace(f, s));
  }
  return train.concat(cabin);
}

// Draws one frame into buf. opts = { models = true, post = true, snow = true,
// glass = true }: each switches off a group of passes so tests can compare
// paths. `frame` may be fractional — the shutter renders each output frame at
// sub-frame times, so nothing here assumes an integer.
export function renderLayers(buf, frame, opts = {}) {
  const { models = true, post = true, snow = true, glass = true } = opts;

  // 0. The base, so no pixel is left with alpha 0.
  clear(buf, BASE[0], BASE[1], BASE[2]);

  // 1. The moving camera and the per-frame environment.
  const cam = cameraAt(frame, buf.width, buf.height);
  const env = envAt(frame);
  const t = timeAt(frame);
  const cx = coachX(t);
  // The lens is in the compartment once it has passed the opening plane: the
  // cabin layers are then drawn in order, in front of the shell, and the
  // landscape behind it is hidden.
  const inside =
    cam.pos[2] > -1.6 &&
    cam.pos[0] >= cx - 10.2 && cam.pos[0] <= cx + 10.2 &&
    cam.pos[1] >= 32.9 && cam.pos[1] <= 35.9;

  // 2. The sky.
  drawSky(buf, cam);

  // 3. The valley: the frozen river (a per-pixel ice pass), the soft contact
  //    shadows where the piers meet it, then the static terrain, drawn after
  //    the sky and before every train/cabin face as its own pass — never
  //    intermixed with the cabin's sort biases. Skipped when the lens is
  //    inside the carriage, where the landscape is hidden, and when models are
  //    off, so models:false omits all geometry including terrain.
  if (models && !inside) {
    drawIce(buf, cam);
    drawPierShadows(buf, cam);
    drawFaces(buf, cam, valleyFaces(), valleyShade());
  }

  // 4. The train and the cabin, antialiased in a 2x layer and composited down.
  //    The face ids are cleared each frame and kept between calls, like the
  //    layer. The bridge is drawn in the same layer in three passes so the
  //    painter's order is right: the far truss, piers, deck and track behind
  //    the train, then the train and cabin, then the near truss last, so its
  //    diagonals occlude the train while the lens is on the -Z side. Once the
  //    lens has crossed the near truss plane the near truss is not drawn.
  if (models) {
    const lw = 2 * buf.width;
    const lh = 2 * buf.height;
    if (!layer || layer.width !== lw || layer.height !== lh) {
      layer = createBuffer(lw, lh);
      ids = new Uint16Array(lw * lh);
    }
    const cam2 = cameraAt(frame, lw, lh);
    // Pass 1: the portal and the bridge's far geometry, behind the train.
    // Inside the carriage there is nothing to see of them, so the layer is
    // not cleared and composited at all for this pass.
    if (!inside) {
      clearLayer(layer);
      drawFaces(layer, cam2, tunnelFaces(), tunnelShade());
      drawFaces(layer, cam2, bridgeFarFaces(), bridgeShade(), null);
      compositeLayer(buf, layer, 2);
    }

    // Pass 2: the approach glow and the headlamp beam, added straight onto the
    // frame so they stay soft (never an opaque overlay) and sit behind the
    // train and the near truss that pass 3 paints over them.
    if (!inside) {
      drawTunnelGlow(buf, cam, t);
      drawHeadlampBeam(buf, cam, t);
    }

    // Pass 3: the train and the cabin, then the near truss last. The glass is
    // shaded onto the visible panes and the open bay in between, so the truss
    // still occludes it.
    clearLayer(layer);
    const faces = sceneFaces(t, inside);
    ids.fill(0);
    drawFaces(layer, cam2, faces, shadeFor(env, t), ids);
    if (glass !== false) drawGlass(layer, cam2, faces, ids, t);
    if (!inside && cam.pos[2] < -BRIDGE.trussZ) {
      drawFaces(layer, cam2, bridgeNearFaces(), bridgeShade(), null);
    }
    compositeLayer(buf, layer, 2);
  }

  // 5. The snow: soft world flakes drawn onto the final buffer before bloom,
  //    only when the models are on and the lens is outside the carriage. The
  //    whole pass tapers to nothing as the lens closes on the coach's glass.
  if (models && snow !== false && !inside) {
    drawSnow(buf, cam, t);
  }

  // 6. The exposure ramp, bloom and vignette.
  if (post) {
    exposureRamp(buf, t);
    bloom(buf, { threshold: 215, radius: 24, amount: 0.42 });
    vignette(buf, 0.25);
  }
}

// The whole frame, everything on. A 180-degree shutter: the output is the
// average of two complete instantaneous samples taken at the midpoints of two
// equal half-frame bins, i.e. at frame - 0.125 and frame + 0.125. Nothing is
// snapped to an integer, so a fractional frame stays fractional; the two
// scratch buffers are re-created only when the size changes, and each channel
// mean is rounded, so the result is deterministic and repeatable even after
// seeking backwards. Negative sample times are clamped at the film start.
const SHUTTER_OFFSET = 0.125;
let shutterA = null;
let shutterB = null;

export function renderFrame(buf, frame) {
  const f0 = Math.max(0, frame - SHUTTER_OFFSET);
  const f1 = Math.max(0, frame + SHUTTER_OFFSET);
  if (
    !shutterA ||
    shutterA.width !== buf.width ||
    shutterA.height !== buf.height
  ) {
    shutterA = createBuffer(buf.width, buf.height);
    shutterB = createBuffer(buf.width, buf.height);
  }
  renderLayers(shutterA, f0);
  renderLayers(shutterB, f1);
  const a = shutterA.data;
  const b = shutterB.data;
  const d = buf.data;
  for (let i = 0; i < d.length; i++) {
    d[i] = Math.round((a[i] + b[i]) / 2);
  }
}
