// Tests for T-017: the finished film must be playable in the dashboard. The
// server serves .webm, answers byte ranges and HEAD; the dashboard offers a
// typed MP4 source that falls through to a typed WebM source; render.js joins
// an MP4 with +faststart and an optional VP9 WebM from the same frames.
// Nothing here opens a socket: the handler is driven with request and
// response doubles over a small fixture, and the rest are pure helpers and
// source inspection.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentType, parseByteRange, handleRequest } from '../tools/serve.js';
import { mp4Args, webmArgs } from '../render.js';
import { FPS, FRAMES } from '../src/film.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

// A fixture the handler can stream: a thousand known bytes, both video
// extensions, in the gitignored out folder. Created before the tests, removed
// after them.
const FIXTURE = Buffer.from('0123456789'.repeat(100));
const WEBM_FIXTURE = path.join(root, 'out', 'browser-video-fixture.webm');
const MP4_FIXTURE = path.join(root, 'out', 'browser-video-fixture.mp4');

before(() => {
  mkdirSync(path.join(root, 'out'), { recursive: true });
  writeFileSync(WEBM_FIXTURE, FIXTURE);
  writeFileSync(MP4_FIXTURE, FIXTURE);
});

after(() => {
  rmSync(WEBM_FIXTURE, { force: true });
  rmSync(MP4_FIXTURE, { force: true });
});

// A response double that records everything the handler wrote to it. Video
// responses arrive as chunks through write(); small ones as one end() body.
function fakeRes() {
  return {
    statusCode: undefined,
    headers: undefined,
    chunks: [],
    body: undefined,
    writeHead(status, headers) {
      this.statusCode = status;
      this.headers = headers;
    },
    write(chunk) {
      this.chunks.push(Buffer.from(chunk));
      return true;
    },
    end(data) {
      this.body = data;
    },
    payload() {
      return this.chunks.length > 0 ? Buffer.concat(this.chunks) : this.body;
    },
  };
}

// Drives the handler with a full request and returns what it wrote.
async function serve(url, { method, headers } = {}) {
  const res = fakeRes();
  await handleRequest({ url, method, headers }, res);
  return res;
}

// ---------------------------------------------------------------- the MIME

test('the server serves webm as video/webm', () => {
  assert.equal(contentType('.webm'), 'video/webm');
  assert.equal(contentType('.WEBM'), 'video/webm');
  assert.equal(contentType('.mp4'), 'video/mp4');
});

// ---------------------------------------------------------------- the ranges

test('parseByteRange reads a closed range', () => {
  assert.deepEqual(parseByteRange('bytes=0-499', 1000), { start: 0, end: 499 });
  assert.deepEqual(parseByteRange('bytes=500-999', 1000), { start: 500, end: 999 });
});

test('parseByteRange clamps the end of a range to the file', () => {
  assert.deepEqual(parseByteRange('bytes=900-2000', 1000), { start: 900, end: 999 });
});

test('parseByteRange reads an open-ended range', () => {
  assert.deepEqual(parseByteRange('bytes=800-', 1000), { start: 800, end: 999 });
});

test('parseByteRange reads a suffix range', () => {
  assert.deepEqual(parseByteRange('bytes=-200', 1000), { start: 800, end: 999 });
  // A suffix longer than the file is the whole file.
  assert.deepEqual(parseByteRange('bytes=-5000', 1000), { start: 0, end: 999 });
});

test('parseByteRange marks unsatisfiable ranges false', () => {
  assert.equal(parseByteRange('bytes=1000-', 1000), false);
  assert.equal(parseByteRange('bytes=2000-3000', 1000), false);
  // An empty file satisfies no range at all.
  assert.equal(parseByteRange('bytes=0-', 0), false);
});

test('parseByteRange ignores headers it cannot use', () => {
  assert.equal(parseByteRange('bytes=5-2', 1000), null); // last before first
  assert.equal(parseByteRange('bytes=0-1,4-5', 1000), null); // multi-range
  assert.equal(parseByteRange('chars=0-1', 1000), null); // other unit
  assert.equal(parseByteRange('bytes=-', 1000), null); // names no range
  assert.equal(parseByteRange('bytes=-0', 1000), null); // zero-length suffix
  assert.equal(parseByteRange(undefined, 1000), null); // no header at all
  assert.equal(parseByteRange('', 1000), null);
});

// ------------------------------------------------------- the handler, whole

test('a GET of a video file is 200 with length and ranges', async () => {
  const res = await serve('/out/browser-video-fixture.webm');
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['content-type'], 'video/webm');
  assert.equal(res.headers['content-length'], FIXTURE.length);
  assert.equal(res.headers['accept-ranges'], 'bytes');
  assert.ok(res.payload().equals(FIXTURE));
});

test('a bare request without headers or method still gets the file', async () => {
  const res = fakeRes();
  await handleRequest({ url: '/out/browser-video-fixture.webm' }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['content-type'], 'video/webm');
  assert.ok(res.payload().equals(FIXTURE));
});

test('an mp4 gets the same treatment', async () => {
  const res = await serve('/out/browser-video-fixture.mp4');
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['content-type'], 'video/mp4');
  assert.equal(res.headers['accept-ranges'], 'bytes');
  assert.equal(res.headers['content-length'], FIXTURE.length);
});

test('a closed byte range is 206 with Content-Range and the slice', async () => {
  const res = await serve('/out/browser-video-fixture.webm', {
    headers: { range: 'bytes=100-599' },
  });
  assert.equal(res.statusCode, 206);
  assert.equal(res.headers['content-type'], 'video/webm');
  assert.equal(res.headers['content-range'], 'bytes 100-599/1000');
  assert.equal(res.headers['content-length'], 500);
  assert.equal(res.headers['accept-ranges'], 'bytes');
  assert.ok(res.payload().equals(FIXTURE.subarray(100, 600)));
});

test('an open-ended byte range is 206 to the end of the file', async () => {
  const res = await serve('/out/browser-video-fixture.webm', {
    headers: { range: 'bytes=900-' },
  });
  assert.equal(res.statusCode, 206);
  assert.equal(res.headers['content-range'], 'bytes 900-999/1000');
  assert.equal(res.headers['content-length'], 100);
  assert.ok(res.payload().equals(FIXTURE.subarray(900)));
});

test('a suffix byte range is 206 with the last bytes', async () => {
  const res = await serve('/out/browser-video-fixture.webm', {
    headers: { range: 'bytes=-250' },
  });
  assert.equal(res.statusCode, 206);
  assert.equal(res.headers['content-range'], 'bytes 750-999/1000');
  assert.equal(res.headers['content-length'], 250);
  assert.ok(res.payload().equals(FIXTURE.subarray(750)));
});

test('a range past the end of the file is 416 naming the whole size', async () => {
  for (const range of ['bytes=1000-', 'bytes=2000-3000']) {
    const res = await serve('/out/browser-video-fixture.webm', { headers: { range } });
    assert.equal(res.statusCode, 416, range);
    assert.equal(res.headers['content-range'], 'bytes */1000');
    assert.equal(res.payload(), undefined);
  }
});

test('a range the server cannot use is ignored and the file served whole', async () => {
  for (const range of ['bytes=5-2', 'bytes=0-1,4-5']) {
    const res = await serve('/out/browser-video-fixture.webm', { headers: { range } });
    assert.equal(res.statusCode, 200, range);
    assert.ok(res.payload().equals(FIXTURE));
  }
});

test('HEAD reports a video file without a payload', async () => {
  const res = await serve('/out/browser-video-fixture.webm', { method: 'HEAD' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['content-type'], 'video/webm');
  assert.equal(res.headers['content-length'], FIXTURE.length);
  assert.equal(res.headers['accept-ranges'], 'bytes');
  assert.equal(res.chunks.length, 0);
  assert.equal(res.body, undefined);
});

test('HEAD of a small file also carries no payload', async () => {
  const res = await serve('/package.json', { method: 'HEAD' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.chunks.length, 0);
  assert.equal(res.body, undefined);
  assert.ok(res.headers['content-length'] > 0);
});

test('a missing video file is 404, by GET and by HEAD', async () => {
  const get = await serve('/out/no-such-film.webm');
  assert.equal(get.statusCode, 404);
  const head = await serve('/out/no-such-film.webm', { method: 'HEAD' });
  assert.equal(head.statusCode, 404);
  assert.equal(head.body, undefined);
});

// ------------------------------------------------------- the export options

test('the mp4 join is H.264 with faststart, at the film rate and length', () => {
  const args = mp4Args('out');
  const pair = (flag, value) => {
    const i = args.indexOf(flag);
    assert.ok(i !== -1, `mp4 args are missing ${flag}`);
    assert.equal(args[i + 1], value);
  };
  pair('-c:v', 'libx264');
  pair('-framerate', String(FPS));
  pair('-frames:v', String(FRAMES));
  pair('-movflags', '+faststart');
  assert.ok(args.includes(path.join('out', 'frame-%04d.png')));
  assert.ok(args.includes(path.join('out', 'film.mp4')));
});

test('the webm fallback encodes vp9 from the same frames', () => {
  const args = webmArgs('out');
  const pair = (flag, value) => {
    const i = args.indexOf(flag);
    assert.ok(i !== -1, `webm args are missing ${flag}`);
    assert.equal(args[i + 1], value);
  };
  pair('-c:v', 'libvpx-vp9');
  pair('-framerate', String(FPS));
  pair('-frames:v', String(FRAMES));
  pair('-row-mt', '1');
  pair('-threads', '6');
  pair('-tile-columns', '2');
  pair('-deadline', 'good');
  pair('-cpu-used', '4');
  pair('-crf', '25');
  pair('-b:v', '0');
  pair('-pix_fmt', 'yuv420p');
  assert.ok(args.includes(path.join('out', 'frame-%04d.png')));
  assert.ok(args.includes(path.join('out', 'film.webm')));
});

// ------------------------------------------------------- the fallback sources

test('the dashboard offers a typed MP4 source before a typed WebM source', () => {
  const html = read('dashboard.html');
  const mp4 = html.indexOf('video/mp4; codecs="avc1.640020"');
  const webm = html.indexOf('video/webm; codecs="vp9"');
  assert.ok(mp4 !== -1, 'dashboard.html has no typed MP4 source');
  assert.ok(webm !== -1, 'dashboard.html has no typed WebM source');
  // The browser tries the sources in order, so the MP4 must come first for
  // the fall-through to the WebM to work.
  assert.ok(mp4 < webm, 'the MP4 source must be tried before the WebM');
});

test('the dashboard player has controls and playsinline', () => {
  const html = read('dashboard.html');
  assert.ok(html.includes('controls'), 'the video must have controls');
  assert.ok(html.includes('playsinline'), 'the video must play inline');
});

test('the dashboard builds the player once and links the video files', () => {
  const html = read('dashboard.html');
  assert.ok(html.includes("createElement('video')"), 'no video element is built');
  // Persistent: the player is built only when it does not exist yet, so a
  // poll never recreates it.
  assert.ok(/if \(!filmPlayer\)/.test(html), 'the player is not persistent');
  // Direct links to the files that are present.
  assert.ok(html.includes('/out/film.mp4'), 'no direct link to film.mp4');
  assert.ok(html.includes('/out/film.webm'), 'no direct link to film.webm');
});