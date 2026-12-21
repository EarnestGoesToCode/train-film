#!/usr/bin/env node
// Renders the T-004 models (headland, lighthouse, houses) to PNG files so
// the director can look. Node only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createBuffer, clear } from '../src/buffer.js';
import { encodePNG } from '../src/png.js';
import { createCamera } from '../src/camera.js';
import { drawFaces } from '../src/render3d.js';
import { normalize, dot } from '../src/vec3.js';
import { allModels } from '../src/models.js';

// Throwaway shading so the shapes read: face.colour scaled by a lambert
// factor against the light direction L.
const L = normalize([-0.5, 0.6, -0.6]);
const shade = (face, normal) => {
  const k = 0.5 + 0.5 * Math.max(0, dot(normal, L));
  return face.colour.map((c) => c * k);
};

const views = [
  { pos: [0, 6, -600], target: [30, 40, 0] },
  { pos: [-40, 10, -160], target: [30, 40, 0] },
  { pos: [-220, 90, -220], target: [60, 20, 20] },
];

mkdirSync('out', { recursive: true });

const faces = allModels();
views.forEach((view, i) => {
  const buf = createBuffer(1280, 720);
  clear(buf, 96, 110, 140);
  const cam = createCamera({ ...view, fov: 40 });
  const started = performance.now();
  drawFaces(buf, cam, faces, shade);
  const elapsed = performance.now() - started;
  const file = path.join('out', `preview-${i + 1}.png`);
  writeFileSync(file, encodePNG(buf));
  console.log(`${file} rendered in ${elapsed.toFixed(1)} ms`);
});