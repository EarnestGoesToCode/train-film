// Everything the browser loads must be browser-safe: starting from
// src/player.js, no module in the import graph may contain node: or
// import a bare package name, and index.html must have the player hooks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Every import specifier in a source file.
const IMPORT_RE = /\bimport\s+(?:[^'"]*?\bfrom\s+)?['"]([^'"]+)['"]/g;

function read(rel) {
  return readFileSync(path.join(root, rel), 'utf8');
}

// Follow every relative import from start and collect the module paths.
function reachable(start) {
  const seen = new Set();
  const stack = [start];
  while (stack.length > 0) {
    const rel = stack.pop();
    if (seen.has(rel)) continue;
    seen.add(rel);
    const source = read(rel);
    for (const m of source.matchAll(IMPORT_RE)) {
      const spec = m[1];
      if (spec.startsWith('.')) {
        stack.push(
          path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec)),
        );
      }
    }
  }
  return seen;
}

test('every module reachable from src/player.js is browser-safe', () => {
  const mods = reachable('src/player.js');
  assert.ok(mods.has('src/player.js'), 'player.js did not reach itself');
  assert.ok(mods.has('src/scene.js'), 'player.js does not reach scene.js');
  assert.ok(mods.has('src/buffer.js'), 'player.js does not reach buffer.js');
  for (const rel of mods) {
    const source = read(rel);
    assert.ok(!source.includes('node:'), `${rel} contains node:`);
    for (const m of source.matchAll(IMPORT_RE)) {
      assert.ok(
        m[1].startsWith('.'),
        `${rel} imports a bare package name: ${m[1]}`,
      );
    }
  }
});

test('index.html has the player hooks', () => {
  const html = read('index.html');
  for (const id of ['film', 'play', 'scrub', 'info']) {
    assert.ok(html.includes(`id="${id}"`), `index.html is missing id="${id}"`);
  }
  assert.ok(
    html.includes('<script type="module" src="./src/player.js"></script>'),
    'index.html is missing the module script tag for src/player.js',
  );
});