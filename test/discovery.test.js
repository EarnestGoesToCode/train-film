// Tests for crew/discovery.mjs (T-019): the bounded loopback readiness check
// and the strict retry rule for a standalone OpenCode start. Everything runs
// on a mock fetch: no network, no real dispatches, no settings changed.
// node:test and node:assert/strict only.
import test from 'node:test';
import assert from 'node:assert/strict';

const { analyzeLog, checkLocalOllama, isRetryableStartupError, shouldRetryStartup } =
  await import('../crew/discovery.mjs');

const res = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});
const tagsWith = (names) => res(200, { models: names.map((name) => ({ name })) });
const noSleep = async () => {};
const url = (call) => call.url.replace(/^https?:\/\/[^/]+/, '');

test('a transient 500 on /api/tags is retried, then the model is confirmed via /api/show', async () => {
  const calls = [];
  const fetchImpl = async (u, opts) => {
    calls.push({ url: String(u), method: opts?.method ?? 'GET', redirect: opts?.redirect, signal: opts?.signal, body: opts?.body });
    if (String(u).endsWith('/api/tags')) {
      return calls.filter((c) => c.url.endsWith('/api/tags')).length === 1 ? res(500, {}) : tagsWith(['qwen4:35b-a3b']);
    }
    return res(200, {});
  };
  const r = await checkLocalOllama({ fetchImpl, sleep: noSleep });
  assert.equal(r.ok, true);
  assert.equal(r.missingModel, false);
  assert.equal(r.endpoint, '/api/show');
  assert.deepEqual(
    calls.map((c) => `${c.method} ${url(c)}`),
    ['GET /api/tags', 'GET /api/tags', 'POST /api/show'],
  );
  assert.ok(calls.every((c) => c.redirect === 'error'), 'redirects must never be followed');
  assert.ok(calls.every((c) => c.url.startsWith('http://127.0.0.1:11434/')), 'loopback only');
  assert.ok(calls.every((c) => c.signal instanceof AbortSignal), 'every fetch gets a timeout signal');
  assert.notEqual(calls[2].signal, calls[1].signal, '/api/show gets its own fresh signal, not the /api/tags one');
  assert.equal(JSON.parse(calls[2].body).name, 'qwen4:35b-a3b');
});

test('only the literal model name counts; any tag suffix is a different model', async () => {
  const check = (name) => checkLocalOllama({
    fetchImpl: async (u) => (String(u).endsWith('/api/tags') ? tagsWith([name]) : res(200, {})),
    sleep: noSleep,
  });
  const exact = await check('qwen4:35b-a3b');
  assert.equal(exact.ok, true, 'the literal full tagged name must count as installed');
  for (const name of ['qwen4:35b-a3b:latest', 'qwen4:35b-a3b:extra']) {
    const r = await check(name);
    assert.equal(r.ok, false, `${name} must not count as installed`);
    assert.equal(r.missingModel, true);
  }
});

test('a missing model is reported distinctly from a transient failure', async () => {
  const r = await checkLocalOllama({
    fetchImpl: async (u) => (String(u).endsWith('/api/tags') ? tagsWith(['llama3:8b']) : res(200, {})),
    sleep: noSleep,
  });
  assert.equal(r.ok, false);
  assert.equal(r.missingModel, true);
  assert.equal(r.endpoint, '/api/tags');
  assert.equal(r.status, 200);
  assert.match(r.detail, /qwen4:35b-a3b/);
  assert.match(r.detail, /not installed/);
});

test('a similar name does not count as the exact model', async () => {
  const r = await checkLocalOllama({
    fetchImpl: async (u) => (String(u).endsWith('/api/tags') ? tagsWith(['qwen4:35b-a3b-plus']) : res(200, {})),
    sleep: noSleep,
  });
  assert.equal(r.ok, false);
  assert.equal(r.missingModel, true);
});

test('failures are bounded: at most three attempts, then a final report', async () => {
  let tags = 0;
  const r = await checkLocalOllama({
    fetchImpl: async (u) => {
      if (String(u).endsWith('/api/tags')) { tags++; return res(500, {}); }
      return res(200, {});
    },
    sleep: noSleep,
  });
  assert.equal(r.ok, false);
  assert.equal(tags, 3, 'tags must be tried at most three times');
  assert.equal(r.endpoint, '/api/tags');
  assert.equal(r.status, 500);
  assert.equal(r.missingModel, false);
});

test('a failing /api/show is bounded and reported by its own endpoint', async () => {
  let shows = 0;
  const r = await checkLocalOllama({
    fetchImpl: async (u) => {
      if (String(u).endsWith('/api/tags')) return tagsWith(['qwen4:35b-a3b']);
      shows++;
      return res(500, {});
    },
    sleep: noSleep,
  });
  assert.equal(r.ok, false);
  assert.equal(shows, 3);
  assert.equal(r.endpoint, '/api/show');
  assert.equal(r.status, 500);
  assert.equal(r.missingModel, false);
});

test('a refused connection stays bounded with a short detail', async () => {
  let n = 0;
  const r = await checkLocalOllama({
    fetchImpl: async () => { n++; throw new TypeError('fetch failed'); },
    sleep: noSleep,
  });
  assert.equal(r.ok, false);
  assert.equal(n, 3);
  assert.equal(r.status, 0);
  assert.match(r.detail, /fetch failed/);
});

test('a fetch timeout is reported as a timeout', async () => {
  const err = new Error('The operation was aborted due to timeout');
  err.name = 'TimeoutError';
  const r = await checkLocalOllama({ fetchImpl: async () => { throw err; }, sleep: noSleep });
  assert.match(r.detail, /timed out/);
});

test('only loopback hosts are allowed', async () => {
  await assert.rejects(checkLocalOllama({ baseUrl: 'https://ollama.example.com' }), /loopback/);
});

test('only the two explicit ollama startup errors are retryable', () => {
  assert.equal(isRetryableStartupError('ProviderError: provider.no-route (ollama/qwen4:35b-a3b)'), true);
  assert.equal(isRetryableStartupError('Unsupported package: ollama provider'), true);
  assert.equal(isRetryableStartupError('rate limit exceeded'), false);
  assert.equal(isRetryableStartupError('provider.no-route (anthropic)'), false);
  assert.equal(isRetryableStartupError('Unsupported package for anthropic'), false);
  assert.equal(isRetryableStartupError(''), false);
  assert.equal(isRetryableStartupError(undefined), false);
});

test('analyzeLog separates errors from work and flags unparseable nonempty lines', () => {
  const text = [
    JSON.stringify({ type: 'error', error: { name: 'ProviderError', data: { code: 'provider.no-route' } } }),
    'not json',
    JSON.stringify({ type: 'text', part: { text: 'hi' } }),
  ].join('\n');
  const a = analyzeLog(text);
  assert.equal(a.workOccurred, true);
  assert.equal(a.errorTexts.length, 1);
  assert.match(a.errorTexts[0], /provider\.no-route/);
  assert.equal(a.unparseable, true, 'a nonempty non-JSON line must be flagged');
  const errOnly = analyzeLog(JSON.stringify({ type: 'error', error: 'Unsupported package' }));
  assert.equal(errOnly.workOccurred, false);
  assert.equal(errOnly.unparseable, false);
  assert.equal(analyzeLog('').workOccurred, false);
  assert.equal(analyzeLog('').unparseable, false);
  const garbage = analyzeLog('garbage');
  assert.equal(garbage.workOccurred, false);
  assert.equal(garbage.unparseable, true, 'garbage must be flagged unparseable, not silently ignored');
});

const base = {
  retries: 0,
  signalled: false,
  timedOut: false,
  workOccurred: false,
  killedSignal: null,
  unparseableLog: false,
  headUnchanged: true,
  clean: true,
  errorTexts: ['ProviderError: provider.no-route (ollama/qwen4:35b-a3b)'],
};

test('a startup-only failure may be retried at most twice', () => {
  assert.equal(shouldRetryStartup(base), true);
  assert.equal(shouldRetryStartup({ ...base, retries: 1 }), true);
  assert.equal(shouldRetryStartup({ ...base, retries: 2 }), false);
  assert.equal(shouldRetryStartup({ ...base, retries: 3 }), false);
});

test('a retry is refused after work, a signal, a timeout, a killed child, an unparseable log, or any git change', () => {
  assert.equal(shouldRetryStartup({ ...base, workOccurred: true }), false);
  assert.equal(shouldRetryStartup({ ...base, signalled: true }), false);
  assert.equal(shouldRetryStartup({ ...base, timedOut: true }), false);
  assert.equal(shouldRetryStartup({ ...base, killedSignal: 'SIGTERM' }), false);
  assert.equal(shouldRetryStartup({ ...base, unparseableLog: true }), false);
  assert.equal(shouldRetryStartup({ ...base, headUnchanged: false }), false);
  assert.equal(shouldRetryStartup({ ...base, clean: false }), false);
});

test('a retry is refused for any error that is not one of the two explicit ones', () => {
  assert.equal(shouldRetryStartup({ ...base, errorTexts: ['context deadline exceeded'] }), false);
  assert.equal(shouldRetryStartup({ ...base, errorTexts: ['provider.no-route (anthropic)'] }), false);
  assert.equal(shouldRetryStartup({ ...base, errorTexts: [] }), false, 'no error at all is not retryable');
});

test('a retry is refused when unrelated errors are mixed in with the retryable one', () => {
  const retryable = 'ProviderError: provider.no-route (ollama/qwen4:35b-a3b)';
  assert.equal(shouldRetryStartup({ ...base, errorTexts: [retryable, 'rate limit exceeded'] }), false);
  assert.equal(shouldRetryStartup({ ...base, errorTexts: ['Unsupported package: ollama provider', 'context deadline exceeded'] }), false);
  assert.equal(shouldRetryStartup({ ...base, errorTexts: [retryable, retryable] }), true, 'only retryable errors may repeat');
});