// Tests for crew/stats.mjs: the two pure helpers, and that importing the
// module writes no file. node:test and node:assert/strict only (node:fs and
// node:path are used just to observe the file system for the last test).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// This test must run before any other test imports the module, so that the
// file system is still in its pre-import state when it checks.
test('importing the module writes no file', async () => {
  const statsPath = path.resolve(import.meta.dirname, '..', 'out', 'stats.json');
  const before = fs.existsSync(statsPath) ? fs.statSync(statsPath).mtimeMs : null;
  await import('../crew/stats.mjs');
  const after = fs.existsSync(statsPath) ? fs.statSync(statsPath).mtimeMs : null;
  assert.equal(after, before);
});

const log = (events) => events.map((e) => (typeof e === 'string' ? e : JSON.stringify(e))).join('\n');

test('readLog sums two step_finish events and takes the first and last timestamps', async () => {
  const { readLog } = await import('../crew/stats.mjs');
  const text = log([
    { type: 'step_start', timestamp: 1000 },
    { type: 'step_finish', timestamp: 2000, part: { cost: 1.5, tokens: { input: 100, output: 50 } } },
    { type: 'step_finish', timestamp: 500, part: { cost: 0.25, tokens: { input: 200, output: 25 } } },
    { type: 'text', timestamp: 3000 },
  ]);
  assert.deepEqual(readLog(text), {
    steps: 2,
    tokensIn: 300,
    tokensOut: 75,
    costUsd: 1.75,
    firstTs: 500,
    lastTs: 3000,
  });
});

test('readLog skips a malformed line in the middle without throwing', async () => {
  const { readLog } = await import('../crew/stats.mjs');
  const text = log([
    { type: 'step_finish', timestamp: 10, part: { cost: 1, tokens: { input: 5, output: 2 } } },
    '{"type": "step_finish", "timestamp": 20, "part": ', // cut off mid-write
    { type: 'step_finish', timestamp: 30, part: { cost: 2, tokens: { input: 7, output: 3 } } },
  ]);
  assert.deepEqual(readLog(text), {
    steps: 2,
    tokensIn: 12,
    tokensOut: 5,
    costUsd: 3,
    firstTs: 10,
    lastTs: 30,
  });
});

test('readLog treats missing tokens, missing cost and missing timestamp as 0', async () => {
  const { readLog } = await import('../crew/stats.mjs');
  // No timestamp anywhere: firstTs and lastTs stay 0.
  assert.deepEqual(readLog(log([{ type: 'step_finish', part: { cost: 1, tokens: { input: 5, output: 2 } } }])), {
    steps: 1,
    tokensIn: 5,
    tokensOut: 2,
    costUsd: 1,
    firstTs: 0,
    lastTs: 0,
  });
  // part missing entirely, then tokens and cost missing: all add 0.
  assert.deepEqual(readLog(log([
    { type: 'step_finish', timestamp: 7 },
    { type: 'step_finish', timestamp: 9, part: { tokens: {} } },
  ])), {
    steps: 2,
    tokensIn: 0,
    tokensOut: 0,
    costUsd: 0,
    firstTs: 7,
    lastTs: 9,
  });
});

test('readLog on an empty string gives all zeroes', async () => {
  const { readLog } = await import('../crew/stats.mjs');
  assert.deepEqual(readLog(''), { steps: 0, tokensIn: 0, tokensOut: 0, costUsd: 0, firstTs: 0, lastTs: 0 });
});

test('countStatuses counts done, in progress and open, trimming whitespace', async () => {
  const { countStatuses } = await import('../crew/stats.mjs');
  const lines = [
    'Status: done',
    'Status: in progress (qwen-2)',
    'Status: open',
    '  Status:   done   ',
    'Status: review',          // unknown value: open
    'no status line at all',   // nothing after Status: at all: open
  ];
  assert.deepEqual(countStatuses(lines), { total: 6, done: 2, inProgress: 1, open: 3 });
});
