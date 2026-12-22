#!/usr/bin/env node
// The V1/V2 comparison generator: renders the ten fixed comparison frames
// of the film with the current renderer into out/after, then writes the
// manifest the comparison page reads. The frozen originals the page shows
// on the other side of the wipe are never touched. Node only; built-ins
// only, with the project's own PNG encoder.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createBuffer } from '../src/buffer.js';
import { encodePNG } from '../src/png.js';
import { renderFrame, WIDTH, HEIGHT } from '../src/scene.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// The ten frames the comparison page shows: the valley, the train out of
// the tunnel, the ride alongside, the way in and the last frame, plus the
// beats between them. The page names the same list; test/compare.test.js
// holds the two together.
export const COMPARE_FRAMES = Object.freeze([
  0, 360, 480, 600, 780, 1020, 1320, 1500, 1560, 1740,
]);

// The file name of one frame, zero-padded to four digits like every other
// frame file in the film.
export function frameFileName(n) {
  return `frame-${String(n).padStart(4, '0')}.png`;
}

// The files one run writes, in the order it writes them: the ten frames
// first, the manifest last, so a run that was cut off can never look
// finished to the page.
export function plannedFiles() {
  return [...COMPARE_FRAMES.map(frameFileName), 'manifest.json'];
}

// The manifest record: the frame numbers, the milliseconds each frame
// took, the short git hash of the code that rendered them and the moment
// the run finished. Pure: no I/O, no clock, no randomness.
export function manifestRecord({ timings, revision, refreshedAt }) {
  return {
    revision,
    refreshedAt,
    frames: COMPARE_FRAMES.map((frame) => ({
      frame,
      file: frameFileName(frame),
      ms: timings[frame] ?? null,
    })),
  };
}

// The short git hash of the checkout this run renders from, or 'unknown'
// when there is no git to answer.
function gitRevision() {
  const res = spawnSync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  });
  const rev = res.status === 0 ? (res.stdout ?? '').trim() : '';
  return rev || 'unknown';
}

function main() {
  const outDir = path.join(root, 'out', 'after');
  mkdirSync(outDir, { recursive: true });

  const timings = {};
  for (const frame of COMPARE_FRAMES) {
    const started = performance.now();
    const buf = createBuffer(WIDTH, HEIGHT);
    renderFrame(buf, frame);
    const ms = performance.now() - started;
    writeFileSync(path.join(outDir, frameFileName(frame)), encodePNG(buf));
    timings[frame] = Math.round(ms * 10) / 10;
    console.log(`frame ${frame} in ${ms.toFixed(1)} ms`);
  }

  // The manifest goes down last: until it is written, the page keeps
  // showing the honest waiting state instead of a half-current mix.
  const record = manifestRecord({
    timings,
    revision: gitRevision(),
    refreshedAt: new Date().toISOString(),
  });
  writeFileSync(
    path.join(outDir, 'manifest.json'),
    JSON.stringify(record, null, 2) + '\n',
  );
  console.log('manifest.json written');
}

// Running the file is what triggers the CLI; importing it renders nothing.
if (typeof process.argv[1] === 'string' && process.argv[1].endsWith('compare.js')) {
  main();
}