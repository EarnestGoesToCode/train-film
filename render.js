#!/usr/bin/env node
// CLI: renders frames of the film to PNG files. Node only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createBuffer } from './src/buffer.js';
import { encodePNG } from './src/png.js';
import { renderFrame, WIDTH, HEIGHT, FPS, FRAMES } from './src/scene.js';

function usage() {
  process.stderr.write(
    'Usage: node render.js --frame N | --stills | --all [--out DIR]\n' +
      `       N is an integer in 0..${FRAMES - 1}\n`
  );
}

function fail(message) {
  if (message) process.stderr.write(message + '\n');
  usage();
  process.exit(1);
}

// The seconds the stills show: the valley, the train out of the tunnel,
// the ride alongside, the way in — plus the last frame of the film. The
// frames are derived from these seconds and the rate, so the beats survive
// a change to either number; they are never hardcoded frames.
export const STILL_SECONDS = [0, 7, 17, 24];

export function stillFrames() {
  return [...STILL_SECONDS.map((s) => Math.round(s * FPS)), FRAMES - 1];
}

// Builds the progress record the dashboard reads (tickets/T-028-dashboard.md).
// Pure: no I/O, no clock, no randomness. state = { startedAt, now, total,
// written, done = false, film = false }, with startedAt and now in epoch
// milliseconds. framesPerSecond is written per second since startedAt, rounded
// to one decimal (0 when no time has passed or nothing is written yet);
// etaSeconds is the whole seconds left at that rate, or null when there is no
// rate yet or every frame is already written. done and film pass through.
export function progressRecord(state) {
  const { startedAt, now, total, written, done = false, film = false } = state;
  const elapsedMs = now - startedAt;
  let framesPerSecond = 0;
  if (elapsedMs > 0 && written > 0) {
    framesPerSecond = Math.round((written / (elapsedMs / 1000)) * 10) / 10;
  }
  let etaSeconds = null;
  if (framesPerSecond > 0 && written < total) {
    etaSeconds = Math.round((total - written) / framesPerSecond);
  }
  return {
    startedAt: new Date(startedAt).toISOString(),
    updatedAt: new Date(now).toISOString(),
    total,
    written,
    framesPerSecond,
    etaSeconds,
    done,
    film,
  };
}

function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0) fail(null);

  let outDir = 'out';
  let mode = null;
  let frame = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--out') {
      outDir = argv[i + 1];
      if (outDir === undefined || outDir.startsWith('--')) {
        fail('missing value for --out');
      }
      i++;
    } else if (arg === '--frame') {
      const raw = argv[i + 1];
      if (raw === undefined || !/^[+-]?\d+$/.test(raw)) {
        fail(`bad frame number: ${raw}`);
      }
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 0 || n >= FRAMES) {
        fail(`frame out of range: ${raw}`);
      }
      if (mode !== null) fail('only one mode at a time');
      frame = n;
      mode = 'frame';
      i++;
    } else if (arg === '--stills') {
      if (mode !== null) fail('only one mode at a time');
      mode = 'stills';
    } else if (arg === '--all') {
      if (mode !== null) fail('only one mode at a time');
      mode = 'all';
    } else {
      fail(`unknown argument: ${arg}`);
    }
  }
  if (mode === null) fail('missing mode: --frame N, --stills or --all');

  function writeFrame(frameNumber) {
    const buf = createBuffer(WIDTH, HEIGHT);
    renderFrame(buf, frameNumber);
    const file = path.join(outDir, `frame-${String(frameNumber).padStart(4, '0')}.png`);
    writeFileSync(file, encodePNG(buf));
    return file;
  }

  mkdirSync(outDir, { recursive: true });

  if (mode === 'frame') {
    const started = performance.now();
    const file = writeFrame(frame);
    console.log(`${file} rendered in ${(performance.now() - started).toFixed(1)} ms`);
  } else if (mode === 'stills') {
    for (const n of stillFrames()) {
      console.log(writeFrame(n));
    }
  } else {
    // --all keeps out/progress.json current so the dashboard can watch it.
    const startedAt = Date.now();
    const progressFile = path.join(outDir, 'progress.json');
    const writeProgress = (written, extra = {}) => {
      const record = progressRecord({
        startedAt,
        now: Date.now(),
        total: FRAMES,
        written,
        ...extra,
      });
      writeFileSync(progressFile, JSON.stringify(record, null, 2));
    };

    writeProgress(0);
    for (let n = 0; n < FRAMES; n++) {
      writeFrame(n);
      if ((n + 1) % 30 === 0) console.log(`${n + 1}/${FRAMES} frames written`);
      // Every 10th frame, and the last frame (FRAMES is a multiple of 10).
      if ((n + 1) % 10 === 0) writeProgress(n + 1);
    }
    writeProgress(FRAMES, { done: true });

    const probe = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    if (probe.error || probe.status !== 0) {
      console.log('ffmpeg not found on PATH; skipping film join');
      process.exit(0);
    }
    const join = spawnSync(
      'ffmpeg',
      [
        '-y',
        '-framerate',
        String(FPS),
        '-i',
        path.join(outDir, 'frame-%04d.png'),
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-crf',
        '18',
        // Bound the join to the film: stale frames beyond FRAMES left in
        // the output folder from an earlier, longer run are ignored.
        '-frames:v',
        String(FRAMES),
        path.join(outDir, 'film.mp4'),
      ],
      { stdio: 'inherit' }
    );
    if (join.status !== 0) {
      console.error('ffmpeg failed to join the frames');
      process.exit(1);
    }
    // The film is joined: flip film on, keeping done true. If ffmpeg had been
    // missing or failed we would have exited above and the last write would
    // still read film: false.
    writeProgress(FRAMES, { done: true, film: true });
    console.log(path.join(outDir, 'film.mp4'));
  }
}

// Running the file is what triggers the CLI; importing it renders nothing.
if (typeof process.argv[1] === 'string' && process.argv[1].endsWith('render.js')) {
  main();
}
