// Tests for T-032: the reproducible setup command. Everything here is
// offline: no frame is rendered, no git command is run against the
// repository, and no file outside a temporary fixture is read or written —
// the tests never look at the repository's own out/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BASELINE_REV,
  BASELINE_SHORT,
  baselineFiles,
  installBaselineFiles,
  missingBaselineFiles,
  pctChange,
} from '../tools/benchmark-film.js';
import { COMPARE_FRAMES, frameFileName } from '../tools/compare.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const benchmarkPath = path.join(root, 'tools', 'benchmark-film.js');
const compareHtml = readFileSync(path.join(root, 'compare.html'), 'utf8');

// A fixture folder that is removed whatever the test does with it.
function fixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'benchmark-film-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('the baseline is pinned to the one commit the ticket names', () => {
  assert.equal(BASELINE_REV, '7f9cfeb48c77ddf3810a7d8a3f0dce9ee8a2f35a');
  assert.equal(BASELINE_SHORT, '7f9cfeb');
  assert.ok(
    BASELINE_REV.startsWith(BASELINE_SHORT),
    'the short hash must abbreviate the pinned one',
  );
});

test('the baseline is the ten frames plus the manifest', () => {
  assert.deepEqual(baselineFiles(), [
    ...COMPARE_FRAMES.map(frameFileName),
    'manifest.json',
  ]);
  assert.equal(baselineFiles().length, COMPARE_FRAMES.length + 1);
});

test('a folder without the originals reports every baseline file missing', (t) => {
  const dir = fixture(t);
  const before = path.join(dir, 'out', 'before');
  // The repository's own out/ is irrelevant: the check looks only at the
  // folder it is given.
  assert.deepEqual(missingBaselineFiles(before), baselineFiles());
  // The check creates nothing.
  assert.equal(existsSync(before), false);
});

test('installing never overwrites an original that is already there', (t) => {
  const dir = fixture(t);
  const before = path.join(dir, 'out', 'before');
  mkdirSync(before, { recursive: true });
  const existing = frameFileName(0);
  const fresh = frameFileName(360);
  writeFileSync(path.join(before, existing), 'frozen bytes');
  const sources = {
    'manifest.json': Buffer.from('{"revision":"7f9cfeb"}\n'),
    [existing]: Buffer.from('new bytes'),
    [fresh]: Buffer.from('fresh bytes'),
  };
  const { installed, skipped } = installBaselineFiles(before, sources);
  // Only the missing files are written; the manifest goes last.
  assert.deepEqual(installed, [fresh, 'manifest.json']);
  assert.deepEqual(skipped, [existing]);
  // The original is untouched; the missing files are written.
  assert.equal(
    readFileSync(path.join(before, existing), 'utf8'),
    'frozen bytes',
  );
  assert.equal(
    readFileSync(path.join(before, fresh), 'utf8'),
    'fresh bytes',
  );
  // A second install writes nothing and overwrites nothing.
  const second = installBaselineFiles(before, sources);
  assert.deepEqual(second.installed, []);
  assert.deepEqual(second.skipped, [
    existing,
    fresh,
    'manifest.json',
  ]);
});

test('the percentage change is signed and refuses unusable numbers', () => {
  assert.equal(pctChange(200, 250), 25);
  assert.equal(pctChange(200, 150), -25);
  assert.equal(pctChange(200, 200), 0);
  assert.equal(pctChange(0, 100), null);
  assert.equal(pctChange(100, Number.NaN), null);
  assert.equal(pctChange(Number.NaN, 100), null);
});

test('importing tools/benchmark-film.js builds nothing', () => {
  // A module that built on import would keep this child busy or leave it
  // writing files; a clean, quick exit is the proof it only exports.
  const res = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', `import ${JSON.stringify(benchmarkPath)};`],
    { timeout: 15000, encoding: 'utf8' },
  );
  assert.equal(
    res.status,
    0,
    `the child did not exit on its own: ${res.stderr || res.signal}`,
  );
});

test('the compare page shows the original and V2 times for the selected frame', () => {
  assert.ok(
    compareHtml.includes("'/out/before/manifest.json'"),
    'the page must name the original manifest',
  );
  assert.ok(
    compareHtml.includes('pctChange'),
    'the page must wire the signed percentage change',
  );
  assert.ok(
    compareHtml.includes('→'),
    'the two times are shown as original → V2',
  );
});

test('the page names the setup command only in the waiting states', () => {
  const waiting = /function updateWaiting\(\) \{([\s\S]*?)\n    \}/.exec(
    compareHtml,
  );
  assert.ok(waiting, 'the page has no updateWaiting function');
  assert.ok(
    waiting[1].includes('node tools/benchmark-film.js'),
    'the waiting states must name the setup command',
  );
  const elsewhere = compareHtml.replace(waiting[0], '');
  assert.ok(
    !elsewhere.includes('benchmark-film.js'),
    'the setup command belongs to the empty and error states only',
  );
});