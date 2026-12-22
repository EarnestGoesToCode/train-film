// Tests for crew/benchmark.mjs: request options, distinct prompts, argument
// bounds, throughput arithmetic and the chat transport, all offline.
// node:test, node:assert/strict and node:events only; no request is sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

const bm = await import('../crew/benchmark.mjs');

// A stand-in for node:http's request. It records the call, then, on end(),
// either fails the request, or hands back a fake response that streams the
// given body (or fails mid-stream). Enough of the ClientRequest/IncomingMessage
// surface for chat() to exercise without a live Ollama.
function fakeTransport({ statusCode = 200, body = '', requestError = null, responseError = null } = {}) {
  const calls = [];
  function transport(url, options, callback) {
    calls.push({ url, options });
    const req = new EventEmitter();
    req.end = () => {
      queueMicrotask(() => {
        if (requestError) {
          req.emit('error', requestError);
          return;
        }
        const res = new EventEmitter();
        res.statusCode = statusCode;
        res.setEncoding = () => {};
        callback(res);
        if (responseError) {
          res.emit('error', responseError);
          return;
        }
        res.emit('data', body);
        res.emit('end');
      });
    };
    return req;
  }
  transport.calls = calls;
  return transport;
}

test('importing the module is inert: the CLI guard keeps main from running', async () => {
  // A plain re-import is served from the ESM cache and would not re-run the
  // module body, so a cache-busting query string forces a fresh evaluation.
  // The only code that does I/O is main(), reached solely through the CLI
  // guard; if it ran on import it would log, so a silent import proves the
  // guard held and no request was made.
  const logged = [];
  const origLog = console.log;
  const origErr = console.error;
  console.log = (...args) => logged.push(args);
  console.error = (...args) => logged.push(args);
  try {
    const fresh = await import('../crew/benchmark.mjs?inert-check');
    assert.equal(typeof fresh.chat, 'function');
  } finally {
    console.log = origLog;
    console.error = origErr;
  }
  assert.deepEqual(logged, [], 'importing must not run the CLI or log anything');
});

test('the request body pins the endpoint, model and options', () => {
  assert.equal(bm.API_URL, 'http://127.0.0.1:11434/api/chat');
  assert.equal(bm.REQUEST_TIMEOUT_MS, 20 * 60 * 1000);
  const body = bm.requestBody(4096, 'bench');
  assert.equal(body.model, 'qwen4:35b-a3b');
  assert.equal(body.stream, false);
  assert.equal(body.think, false);
  assert.deepEqual(body.options, { num_ctx: 131072, num_predict: 128, temperature: 0 });
  assert.equal(body.messages.length, 1);
  assert.equal(body.messages[0].role, 'user');
});

test('filler repeats one word with a leading space; the prompt ends with a numbered list', () => {
  assert.equal(bm.filler('bench', 3), ' bench bench bench');
  const content = bm.buildPrompt('bench', 2);
  assert.ok(content.startsWith(' bench bench'));
  assert.ok(content.endsWith(bm.LIST_REQUEST));
  assert.match(bm.LIST_REQUEST, /numbered list/);
});

test('every prompt uses a different filler word', () => {
  assert.equal(new Set(bm.FILLER_WORDS).size, bm.FILLER_WORDS.length);
  const contents = bm.FILLER_WORDS.map((w) => bm.requestBody(4096, w).messages[0].content);
  for (const [i, content] of contents.entries()) {
    assert.ok(content.startsWith(` ${bm.FILLER_WORDS[i]}`));
    for (const [j, word] of bm.FILLER_WORDS.entries()) {
      if (i !== j) assert.ok(!content.includes(` ${word}`), `prompt ${i} also contains word ${word}`);
    }
  }
});

test('parseArgs defaults to 4096 and enforces the 256..130000 range', () => {
  assert.equal(bm.DEFAULT_TOKENS, 4096);
  assert.equal(bm.MIN_TOKENS, 256);
  assert.equal(bm.MAX_TOKENS, 130000);
  assert.equal(bm.parseArgs([]), 4096);
  assert.equal(bm.parseArgs(['256']), 256);
  assert.equal(bm.parseArgs(['130000']), 130000);
  for (const bad of ['255', '130001', '0', '-5', 'abc', '4096.5', '']) {
    assert.throws(() => bm.parseArgs([bad]), `expected "${bad}" to be rejected`);
  }
  assert.throws(() => bm.parseArgs(['4096', 'extra']));
});

test('decode and wall tokens per second', () => {
  assert.equal(bm.decodeTokensPerSec(128, 4e9), 32); // 128 tokens in 4 s
  assert.equal(bm.decodeTokensPerSec(128, 0), null);
  assert.equal(bm.decodeTokensPerSec(128, undefined), null);
  assert.equal(bm.wallTokensPerSec(1128, 5000), 225.6); // 1128 tokens in 5 s
  assert.equal(bm.wallTokensPerSec(100, 0), null);
  assert.equal(bm.wallTokensPerSec(100, -1), null);
});

test('summarize records counts, timestamps and rates', () => {
  const s = bm.summarize({
    label: 'single',
    requestedTokens: 1000,
    response: { prompt_eval_count: 1010, eval_count: 128, eval_duration: 2e9 },
    startedMs: 1000,
    finishedMs: 6000,
  });
  assert.equal(s.promptEvalCount, 1010);
  assert.equal(s.evalCount, 128);
  assert.equal(s.wallMs, 5000);
  assert.equal(s.startedAt, new Date(1000).toISOString());
  assert.equal(s.finishedAt, new Date(6000).toISOString());
  assert.equal(s.decodeTokensPerSec, 64); // 128 tokens in 2 s
  assert.equal(s.wallTokensPerSec, 1138 / 5); // (1010 + 128) tokens in 5 s
});

test('summarize fails on missing counts and on a prompt under 90%', () => {
  const base = { label: 'x', requestedTokens: 1000, startedMs: 0, finishedMs: 1000 };
  assert.throws(() => bm.summarize({ ...base, response: {} }), /prompt_eval_count/);
  assert.throws(() => bm.summarize({ ...base, response: { prompt_eval_count: 1000 } }), /missing eval_count/);
  assert.throws(
    () => bm.summarize({ ...base, response: { prompt_eval_count: 899, eval_count: 1 } }),
    /90%/,
  );
  const ok = bm.summarize({ ...base, response: { prompt_eval_count: 900, eval_count: 1, eval_duration: 1e9 } });
  assert.equal(ok.wallTokensPerSec, 901); // 901 tokens in 1 s
});

test('chat posts JSON to the fixed endpoint and preserves the counts', async () => {
  const payload = { prompt_eval_count: 4096, eval_count: 128, eval_duration: 2e9, done: true };
  const transport = fakeTransport({ statusCode: 200, body: JSON.stringify(payload) });
  const result = await bm.chat(bm.requestBody(4096, 'bench'), { request: transport });
  assert.deepEqual(result, payload); // counts survive the round trip
  assert.equal(result.prompt_eval_count, 4096);
  assert.equal(result.eval_count, 128);
  const call = transport.calls[0];
  assert.equal(call.url, bm.API_URL);
  assert.equal(call.options.method, 'POST');
  assert.equal(call.options.headers['content-type'], 'application/json');
  assert.equal(call.options.headers['content-length'], Buffer.byteLength(JSON.stringify(bm.requestBody(4096, 'bench'))));
  assert.ok(call.options.signal instanceof AbortSignal, 'a hard timeout signal is attached');
});

test('chat rejects on a non-2xx status', async () => {
  const transport = fakeTransport({ statusCode: 500, body: 'boom' });
  await assert.rejects(
    bm.chat(bm.requestBody(256, 'bench'), { request: transport }),
    /HTTP 500/,
  );
});

test('chat rejects on invalid JSON', async () => {
  const transport = fakeTransport({ statusCode: 200, body: 'not json{' });
  await assert.rejects(
    bm.chat(bm.requestBody(256, 'bench'), { request: transport }),
    /invalid JSON/,
  );
});

test('chat rejects when the request itself errors', async () => {
  const transport = fakeTransport({ requestError: new Error('socket hang up') });
  await assert.rejects(
    bm.chat(bm.requestBody(256, 'bench'), { request: transport }),
    /request to .* failed/,
  );
});

test('chat rejects when the response stream errors', async () => {
  const transport = fakeTransport({ responseError: new Error('aborted') });
  await assert.rejects(
    bm.chat(bm.requestBody(256, 'bench'), { request: transport }),
    /request to .* failed/,
  );
});