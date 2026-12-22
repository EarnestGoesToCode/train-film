// Tests for T-024: the fixed comparison frame set and its file names in
// tools/compare.js, the manifest record the generator writes, the wiring
// of compare.html, and the one link the dashboard gains. Everything here
// is offline: no frame is rendered and no socket is opened.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COMPARE_FRAMES,
  frameFileName,
  manifestRecord,
  plannedFiles,
} from '../tools/compare.js';
import { FRAMES } from '../src/film.js';
import { handleRequest } from '../tools/serve.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const comparePath = path.join(root, 'tools', 'compare.js');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const compareSrc = read('tools/compare.js');
const compareHtml = read('compare.html');
const dashboardHtml = read('dashboard.html');

// A response double that records what the handler wrote to it.
function fakeRes() {
  return {
    statusCode: undefined,
    headers: undefined,
    body: undefined,
    writeHead(status, headers) {
      this.statusCode = status;
      this.headers = headers;
    },
    end(data) {
      this.body = data;
    },
  };
}

test('the comparison frames are exactly the ten the ticket names', () => {
  assert.deepEqual([...COMPARE_FRAMES], [
    0, 360, 480, 600, 780, 1020, 1320, 1500, 1560, 1740,
  ]);
  for (const n of COMPARE_FRAMES) {
    assert.ok(
      Number.isInteger(n) && n >= 0 && n < FRAMES,
      `frame ${n} is outside the film`,
    );
  }
});

test('frame file names are the film\'s own, zero-padded to four digits', () => {
  assert.equal(frameFileName(0), 'frame-0000.png');
  assert.equal(frameFileName(360), 'frame-0360.png');
  assert.equal(frameFileName(1740), 'frame-1740.png');
  for (const n of COMPARE_FRAMES) {
    assert.match(frameFileName(n), /^frame-\d{4}\.png$/);
  }
});

test('the generator plans the ten frames first and the manifest last', () => {
  const files = plannedFiles();
  assert.deepEqual(files.slice(0, -1), COMPARE_FRAMES.map(frameFileName));
  assert.equal(files[files.length - 1], 'manifest.json');
  assert.equal(files.length, COMPARE_FRAMES.length + 1);
});

test('the manifest record carries frames, ms, revision and refresh time', () => {
  const timings = {};
  COMPARE_FRAMES.forEach((n, i) => {
    timings[n] = 100 + i;
  });
  const record = manifestRecord({
    timings,
    revision: 'abc1234',
    refreshedAt: '2026-12-21T12:00:00.000Z',
  });
  assert.equal(record.revision, 'abc1234');
  assert.equal(record.refreshedAt, '2026-12-21T12:00:00.000Z');
  assert.equal(record.frames.length, COMPARE_FRAMES.length);
  record.frames.forEach((entry, i) => {
    assert.equal(entry.frame, COMPARE_FRAMES[i]);
    assert.equal(entry.file, frameFileName(COMPARE_FRAMES[i]));
    assert.equal(entry.ms, 100 + i);
  });
  // The record survives the JSON round trip the page performs.
  assert.deepEqual(JSON.parse(JSON.stringify(record)), record);
});

test('the generator writes only under out/after', () => {
  assert.match(compareSrc, /path\.join\(root, 'out', 'after'\)/);
  assert.ok(
    !compareSrc.includes('before'),
    'the generator must never name the folder the originals live in',
  );
});

test('importing tools/compare.js renders nothing', () => {
  // A module that rendered on import would keep this child busy or leave
  // it writing files; a clean, quick exit is the proof it only exports.
  const res = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', `import ${JSON.stringify(comparePath)};`],
    { timeout: 15000, encoding: 'utf8' },
  );
  assert.equal(
    res.status,
    0,
    `the child did not exit on its own: ${res.stderr || res.signal}`,
  );
});

test('the existing server serves compare.html as a page', async () => {
  const res = fakeRes();
  await handleRequest({ url: '/compare.html' }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['content-type'], 'text/html; charset=utf-8');
  assert.deepEqual(res.body, readFileSync(path.join(root, 'compare.html')));
});

test('the dashboard gains one link to the comparison page', () => {
  assert.match(dashboardHtml, /href="\/compare\.html"/);
  // The player is untouched: the film sources are still there.
  for (const ref of ['out/stats.json', 'out/progress.json', 'out/film.mp4']) {
    assert.ok(dashboardHtml.includes(ref), `dashboard.html lost ${ref}`);
  }
});

test('the page names the same ten frames as the generator', () => {
  const match = /const FRAMES = \[([^\]]+)\]/.exec(compareHtml);
  assert.ok(match, 'compare.html does not declare its frame list');
  const pageFrames = match[1].split(',').map((s) => Number(s.trim()));
  assert.deepEqual(pageFrames, [...COMPARE_FRAMES]);
});

test('the page carries the controls the ticket names', () => {
  for (const id of [
    'stage',
    'before-img',
    'after-img',
    'after-layer',
    'divider',
    'grip',
    'wipe-range',
    'mode-original',
    'mode-split',
    'mode-v2',
    'strip',
    'prev',
    'next',
    'meta',
    'now',
    'waiting',
  ]) {
    assert.ok(
      compareHtml.includes(`id="${id}"`),
      `compare.html is missing id="${id}"`,
    );
  }
  // The range is the keyboard route to the wipe position.
  assert.match(
    compareHtml,
    /<input[^>]+id="wipe-range"[^>]+type="range"[^>]+min="0"[^>]+max="100"/,
  );
  // The three view buttons are toggle buttons.
  for (const id of ['mode-original', 'mode-split', 'mode-v2']) {
    assert.match(
      compareHtml,
      new RegExp(`<button[^>]+id="${id}"[^>]+aria-pressed`),
    );
  }
});

test('every element the script looks up exists in the markup', () => {
  const wanted = [
    ...compareHtml.matchAll(/getElementById\('([^']+)'\)/g),
  ].map((m) => m[1]);
  assert.ok(wanted.length >= 12, 'the page looks up too few elements to be wired');
  for (const id of wanted) {
    assert.ok(
      compareHtml.includes(`id="${id}"`),
      `compare.html has no id="${id}"`,
    );
  }
});

test('the divider is draggable and the images are never stretched', () => {
  assert.ok(compareHtml.includes('pointerdown'), 'no pointer drag on the divider');
  assert.ok(compareHtml.includes('setPointerCapture'));
  assert.ok(
    compareHtml.includes('touch-action: none'),
    'touch dragging needs touch-action: none',
  );
  assert.ok(
    compareHtml.includes('object-fit: contain'),
    'the images must keep their aspect',
  );
  assert.ok(!compareHtml.includes('object-fit: fill'), 'clipping must never stretch an image');
  assert.match(compareHtml, /aspect-ratio:\s*16\s*\/\s*9/);
});

test('arrow keys and prev/next step the selection', () => {
  assert.ok(compareHtml.includes('ArrowLeft'));
  assert.ok(compareHtml.includes('ArrowRight'));
  assert.match(compareHtml, /id="prev"/);
  assert.match(compareHtml, /id="next"/);
});

test('the page polls the manifest and shows its real numbers', () => {
  assert.ok(compareHtml.includes('/out/after/manifest.json'));
  assert.ok(compareHtml.includes('10000'), 'the check interval must be ten seconds');
  assert.ok(compareHtml.includes("'/out/before'"), 'the page must name the originals folder');
  assert.ok(compareHtml.includes("'/out/after'"), 'the page must name the V2 folder');
  assert.ok(compareHtml.includes('.revision'));
  assert.ok(compareHtml.includes('.ms'));
  assert.ok(
    compareHtml.toLowerCase().includes('waiting'),
    'a missing frame needs an honest state',
  );
});

test('the page loads nothing off the machine', () => {
  assert.ok(
    !/https?:\/\//.test(compareHtml),
    'compare.html must not reference an http or https URL',
  );
  assert.ok(!compareHtml.includes('<link'), 'compare.html must not load a stylesheet from anywhere');
});

test('the heading names the film, the renderer and the way back', () => {
  assert.ok(compareHtml.includes('Night Train'));
  assert.ok(compareHtml.includes('Renderer V2'));
  assert.match(compareHtml, /href="\/dashboard\.html"/);
});

test('the stage is capped by the viewport height so the strip stays above the fold', () => {
  assert.match(
    compareHtml,
    /width: min\(100%, max\(\d+px, calc\(\(100vh - \d+px\) \* 16 \/ 9\)\)\)/,
    'the frame width must be limited by the viewport height',
  );
  assert.match(compareHtml, /margin-inline: auto/, 'the capped frame stays centred');
});

test('a full view hides the corner label of the other picture', () => {
  assert.ok(compareHtml.includes('id="corner-original"'));
  assert.ok(compareHtml.includes('id="corner-v2"'));
  assert.match(compareHtml, /cornerOriginal\.hidden = state\.mode === 'v2'/);
  assert.match(compareHtml, /cornerV2\.hidden = state\.mode === 'original'/);
  assert.match(compareHtml, /\.corner\[hidden\] \{ display: none; \}/);
});