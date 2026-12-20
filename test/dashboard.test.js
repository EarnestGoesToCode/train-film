// Tests for the dashboard ticket: the content-type lookup in tools/serve.js,
// that importing it starts no server, and that dashboard.html stays on the
// machine and knows about the files it shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentType } from '../tools/serve.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const servePath = path.join(root, 'tools', 'serve.js');

test('contentType knows the four types the server already served', () => {
  assert.equal(contentType('.html'), 'text/html; charset=utf-8');
  assert.equal(contentType('.js'), 'text/javascript; charset=utf-8');
  assert.equal(contentType('.png'), 'image/png');
  assert.equal(contentType('.mp4'), 'video/mp4');
});

test('contentType knows json and css', () => {
  assert.equal(contentType('.json'), 'application/json; charset=utf-8');
  assert.equal(contentType('.css'), 'text/css; charset=utf-8');
});

test('contentType is case-insensitive', () => {
  assert.equal(contentType('.JSON'), 'application/json; charset=utf-8');
  assert.equal(contentType('.Html'), 'text/html; charset=utf-8');
  assert.equal(contentType('.Mp4'), 'video/mp4');
});

test('contentType gives an unknown extension the generic binary type', () => {
  assert.equal(contentType('.txt'), 'application/octet-stream');
  assert.equal(contentType('.xyz'), 'application/octet-stream');
});

test('importing tools/serve.js starts no server and leaves no handle open', () => {
  // A server started on import would keep this child process alive, so
  // spawnSync would hit its timeout instead of seeing a clean exit.
  const res = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', `import ${JSON.stringify(servePath)};`],
    { timeout: 15000, encoding: 'utf8' },
  );
  assert.equal(
    res.status,
    0,
    `the child did not exit on its own: ${res.stderr || res.signal}`,
  );
});

test('dashboard.html loads nothing off the machine', () => {
  const html = readFileSync(path.join(root, 'dashboard.html'), 'utf8');
  assert.ok(
    !/https?:\/\//.test(html),
    'dashboard.html must not reference an http or https URL',
  );
  for (const ref of [
    'out/stats.json',
    'out/progress.json',
    'out/film.mp4',
    'out/contact-sheet.png',
  ]) {
    assert.ok(html.includes(ref), `dashboard.html does not reference ${ref}`);
  }
});