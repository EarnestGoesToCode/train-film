#!/usr/bin/env node
// The reproducible setup for the comparison page: one command on a clean
// checkout. It renders the V2 frames with the current code, and — the
// first time only — installs the frozen originals from the pinned commit
// so the page has both sides to wipe. Node only; built-ins only, with the
// project's own exports from tools/compare.js naming the frames.
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPARE_FRAMES, frameFileName } from './compare.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// The one commit the frozen originals were rendered with. The archive is
// restricted to the code those frames need, so a clean clone can rebuild
// the originals without any other file or any network.
export const BASELINE_REV = '7f9cfeb48c77ddf3810a7d8a3f0dce9ee8a2f35a';
export const BASELINE_SHORT = '7f9cfeb';
const BASELINE_PATHS = ['package.json', 'src', 'tools/compare.js'];

// The files a complete baseline needs in out/before: the ten frames plus
// the manifest the page reads the original times from.
export function baselineFiles() {
  return [...COMPARE_FRAMES.map(frameFileName), 'manifest.json'];
}

// Which baseline files are missing from a folder. A folder that is not
// there at all means every file is missing. The check writes nothing.
export function missingBaselineFiles(dir) {
  const missing = [];
  for (const name of baselineFiles()) {
    let present = false;
    try {
      present = statSync(path.join(dir, name)).isFile();
    } catch {
      present = false;
    }
    if (!present) missing.push(name);
  }
  return missing;
}

// Install baseline files with exclusive creation: a file that is already
// there is never overwritten — the original always wins — and only the
// given files are written. The manifest goes last, so a baseline that was
// cut off can never look finished to the page. Returns what was written
// and what was skipped.
export function installBaselineFiles(dir, sources) {
  mkdirSync(dir, { recursive: true });
  const installed = [];
  const skipped = [];
  for (const name of Object.keys(sources).sort(byManifestLast)) {
    try {
      writeFileSync(path.join(dir, name), sources[name], { flag: 'wx' });
      installed.push(name);
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      skipped.push(name);
    }
  }
  return { installed, skipped };
}

function byManifestLast(a, b) {
  if (a === 'manifest.json') return 1;
  if (b === 'manifest.json') return -1;
  return a < b ? -1 : a > b ? 1 : 0;
}

// The signed percentage change from the original to V2 for one frame:
// positive means V2 is slower. Null when the numbers cannot answer, so a
// wrong change is never shown. Pure: no I/O, no clock.
export function pctChange(beforeMs, afterMs) {
  if (!Number.isFinite(beforeMs) || !Number.isFinite(afterMs) || beforeMs <= 0) {
    return null;
  }
  return ((afterMs - beforeMs) / beforeMs) * 100;
}

// A uniform failure message for a child process that failed or could not
// even start.
function childFailed(name, res) {
  if (res.error) return `${name} could not start: ${res.error.message}`;
  const stderr = (res.stderr?.toString() || '').trim();
  return `${name} failed with status ${res.status}${stderr ? `: ${stderr}` : ''}`;
}

// The baseline commit must be in this repository's history. A shallow or
// partial clone does not carry it, and the error says exactly what to do.
function ensureBaselineHistory() {
  const res = spawnSync('git', ['cat-file', '-e', `${BASELINE_REV}^{commit}`], {
    cwd: root,
    encoding: 'utf8',
  });
  if (res.error) {
    throw new Error(
      `git is not available (${res.error.message}); the frozen originals ` +
        'cannot be fetched. Install git and run node tools/benchmark-film.js again.',
    );
  }
  if (res.status !== 0) {
    throw new Error(
      `The pinned original commit ${BASELINE_REV} is not in this repository's ` +
        'history. A shallow or partial clone does not carry it: run ' +
        '"git fetch --unshallow" (or fetch the full history), then run node ' +
        'tools/benchmark-film.js again.',
    );
  }
}

// Build the frozen originals in an isolated temporary folder: the pinned
// code is archived and extracted there with tar, its own compare.js
// renders the ten frames, and the manifest it writes — revision
// 'unknown', since the temporary folder is not a checkout — gets the
// pinned short hash. The folder is removed whatever the outcome; no other
// file, worktree or git state is touched.
function buildBaseline() {
  ensureBaselineHistory();
  const tmp = mkdtempSync(path.join(tmpdir(), 'night-train-baseline-'));
  try {
    const archive = spawnSync(
      'git',
      ['archive', '--format=tar', BASELINE_REV, ...BASELINE_PATHS],
      { cwd: root, maxBuffer: 64 * 1024 * 1024 },
    );
    if (archive.status !== 0) {
      throw new Error(childFailed(`git archive of ${BASELINE_REV}`, archive));
    }
    const untar = spawnSync('tar', ['-x', '-C', tmp], { input: archive.stdout });
    if (untar.status !== 0) {
      throw new Error(childFailed('tar', untar));
    }
    // The pinned code renders its own frames in its own folder.
    const run = spawnSync(
      process.execPath,
      [path.join(tmp, 'tools', 'compare.js')],
      { cwd: tmp, stdio: 'inherit' },
    );
    if (run.status !== 0) {
      throw new Error(childFailed('the baseline generator', run));
    }
    const afterDir = path.join(tmp, 'out', 'after');
    const manifestPath = path.join(afterDir, 'manifest.json');
    if (!existsSync(manifestPath)) {
      throw new Error(
        'the baseline generator wrote no manifest; refusing to install a half baseline',
      );
    }
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    // The temporary folder is not a checkout, so the generator recorded
    // 'unknown'; the pinned hash is the honest revision of these frames.
    manifest.revision = BASELINE_SHORT;
    const sources = {};
    for (const name of COMPARE_FRAMES.map(frameFileName)) {
      const file = path.join(afterDir, name);
      if (!existsSync(file)) {
        throw new Error(`the baseline generator wrote no ${name}`);
      }
      sources[name] = readFileSync(file);
    }
    sources['manifest.json'] = Buffer.from(
      JSON.stringify(manifest, null, 2) + '\n',
    );
    return sources;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function main() {
  const outBefore = path.join(root, 'out', 'before');
  const missing = missingBaselineFiles(outBefore);
  if (missing.length > 0) {
    console.log(
      `the originals are incomplete (${missing.length} of ${baselineFiles().length} files missing); building the frozen baseline`,
    );
    let sources;
    try {
      sources = buildBaseline();
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
      return;
    }
    const { installed, skipped } = installBaselineFiles(outBefore, sources);
    console.log(
      `baseline ${BASELINE_SHORT} installed in out/before: ${installed.length} written, ${skipped.length} already present`,
    );
  } else {
    console.log('the originals are already in out/before; refreshing the V2 side');
  }

  // The V2 side: the current checkout renders its own frames and manifest.
  const v2 = spawnSync(
    process.execPath,
    [path.join(root, 'tools', 'compare.js')],
    { cwd: root, stdio: 'inherit' },
  );
  if (v2.status !== 0) {
    console.error(childFailed('the V2 generator', v2));
    process.exitCode = 1;
    return;
  }
  console.log('comparison ready: node tools/serve.js, then open /compare.html');
}

// Running the file is what triggers the CLI; importing it builds nothing.
if (
  typeof process.argv[1] === 'string' &&
  process.argv[1].endsWith('benchmark-film.js')
) {
  main();
}