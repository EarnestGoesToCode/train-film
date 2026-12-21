// Tests for T-016: the preview server stays local to this Mac. It binds the
// IPv4 loopback address only and refuses hidden paths like /.git and /.crew.
// Nothing here opens a socket: the exported handler is driven with request
// and response doubles, and the bind address is read from the source.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentType, isHiddenPath, handleRequest } from '../tools/serve.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const servePath = path.join(root, 'tools', 'serve.js');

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

// Drives the exported handler with a bare request and returns what it wrote.
async function serve(url) {
  const res = fakeRes();
  await handleRequest({ url }, res);
  return res;
}

test('the source binds the loopback address and prints its actual URL', () => {
  const src = readFileSync(servePath, 'utf8');
  // The listen call must name its host explicitly, and it must be loopback.
  assert.match(src, /server\.listen\(\s*port\s*,\s*HOST/);
  assert.match(src, /const HOST = '127\.0\.0\.1';/);
  // The message must print the URL the server is actually bound to.
  assert.match(src, /http:\/\/\$\{HOST\}:\$\{port\}/);
  // Nothing may listen on every interface or on no host at all.
  assert.ok(
    !/\.listen\(\s*\)/.test(src),
    'listen() with no host binds every interface',
  );
  assert.ok(
    !/'0\.0\.0\.0'/.test(src),
    '0.0.0.0 would expose the checkout to the network',
  );
});

test('isHiddenPath flags dot-prefixed segments and leaves normal paths alone', () => {
  assert.equal(isHiddenPath('/.git/config'), true);
  assert.equal(isHiddenPath('/.crew/director.json'), true);
  assert.equal(isHiddenPath('/.gitignore'), true);
  assert.equal(isHiddenPath('/src/.hidden.js'), true);
  assert.equal(isHiddenPath('/'), false);
  assert.equal(isHiddenPath('/index.html'), false);
  assert.equal(isHiddenPath('/dashboard.html'), false);
  assert.equal(isHiddenPath('/src/film.js'), false);
  assert.equal(isHiddenPath('/out/stats.json'), false);
});

test('the index route still serves index.html', async () => {
  const res = await serve('/');
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['content-type'], 'text/html; charset=utf-8');
  assert.deepEqual(res.body, readFileSync(path.join(root, 'index.html')));
});

test('dashboard and asset paths still resolve with their types', async () => {
  const dash = await serve('/dashboard.html');
  assert.equal(dash.statusCode, 200);
  assert.equal(dash.headers['content-type'], 'text/html; charset=utf-8');

  const js = await serve('/src/film.js');
  assert.equal(js.statusCode, 200);
  assert.equal(js.headers['content-type'], 'text/javascript; charset=utf-8');

  const json = await serve('/package.json');
  assert.equal(json.statusCode, 200);
  assert.equal(json.headers['content-type'], 'application/json; charset=utf-8');
});

test('hidden paths are refused with 403, whether or not they exist', async () => {
  for (const url of [
    '/.git/config',
    '/.crew/director.json',
    '/.gitignore',
    '/src/.hidden.js',
    '/%2Egit/config', // the same request, percent-encoded
  ]) {
    const res = await serve(url);
    assert.equal(res.statusCode, 403, `${url} should be forbidden`);
  }
});

test('paths that escape the project folder stay forbidden', async () => {
  // %2F survives URL parsing as an encoded slash, so the decoded pathname
  // really does walk above the project folder.
  const res = await serve('/..%2F..%2Fetc/passwd');
  assert.equal(res.statusCode, 403);
});

test('a malformed percent-encoding is a 400', async () => {
  const res = await serve('/%zz');
  assert.equal(res.statusCode, 400);
});

test('a missing, non-hidden file is a 404', async () => {
  const res = await serve('/no-such-file.png');
  assert.equal(res.statusCode, 404);
});

test('contentType is unchanged by the loopback work', () => {
  assert.equal(contentType('.mp4'), 'video/mp4');
  assert.equal(contentType('.xyz'), 'application/octet-stream');
});