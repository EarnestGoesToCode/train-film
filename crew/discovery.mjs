// Local readiness for the crew's OpenCode workers (T-019).
// OpenCode discovers models asynchronously: a start can race the local Ollama
// server and see an HTTP 500 on /api/tags for a few milliseconds. These small
// helpers give crew/dispatch.mjs a bounded, loopback-only readiness check and
// a strict rule for when a failed standalone start may be retried. No
// external hosts, no redirects, no settings changes; the tests inject a mock
// fetch and never run a real dispatch.

export const DISCOVERY_BASE = 'http://127.0.0.1:11434';
export const DISCOVERY_MODEL = 'qwen4:35b-a3b';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);
const LOOPBACK_ONLY = 'only loopback hosts are allowed';

// Bounded readiness check: GET /api/tags, verify the exact installed model,
// POST /api/show for it. Up to `attempts` tries with a short backoff, one
// timeout per fetch, never following redirects. Returns a report with the
// endpoint, status and a short failure detail; missingModel marks the case
// where Ollama is up but the model is not installed.
export async function checkLocalOllama({
  baseUrl = DISCOVERY_BASE,
  model = DISCOVERY_MODEL,
  fetchImpl = fetch,
  attempts = 3,
  timeoutMs = 5000,
  backoffMs = 300,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
} = {}) {
  let base;
  try { base = new URL(baseUrl); } catch { throw new Error(`discovery: invalid baseUrl ${baseUrl}`); }
  if (!LOOPBACK.has(base.hostname)) throw new Error(`discovery: ${LOOPBACK_ONLY}, got ${base.hostname}`);
  const root = base.href.replace(/\/$/, '');
  let last = null;
  for (let i = 1; i <= attempts; i++) {
    last = await probe(root, model, fetchImpl, timeoutMs);
    if (last.ok) return { ...last, attempts: i };
    if (i < attempts) await sleep(backoffMs * i);
  }
  return { ...last, attempts };
}

async function probe(root, model, fetchImpl, timeoutMs) {
  const opts = { redirect: 'error', signal: AbortSignal.timeout(timeoutMs) };
  let res;
  try {
    res = await fetchImpl(`${root}/api/tags`, opts);
  } catch (e) {
    return { ok: false, endpoint: '/api/tags', status: 0, missingModel: false, detail: describeFetchError(e, timeoutMs) };
  }
  if (!res.ok) return { ok: false, endpoint: '/api/tags', status: res.status, missingModel: false, detail: `HTTP ${res.status} on /api/tags` };
  let body;
  try { body = await res.json(); } catch {
    return { ok: false, endpoint: '/api/tags', status: res.status, missingModel: false, detail: 'invalid JSON on /api/tags' };
  }
  const names = (Array.isArray(body?.models) ? body.models : [])
    .map((m) => (typeof m === 'string' ? m : m?.name ?? m?.model))
    .filter((n) => typeof n === 'string' && n);
  const installed = names.some((n) => n === model || n.startsWith(`${model}:`));
  if (!installed) {
    const have = names.length ? `have: ${names.slice(0, 3).join(', ')}` : 'no models installed';
    return { ok: false, endpoint: '/api/tags', status: res.status, missingModel: true, detail: `model ${model} not installed (${have})` };
  }
  try {
    const show = await fetchImpl(`${root}/api/show`, {
      ...opts,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: model }),
    });
    if (!show.ok) return { ok: false, endpoint: '/api/show', status: show.status, missingModel: false, detail: `HTTP ${show.status} on /api/show` };
    return { ok: true, endpoint: '/api/show', status: show.status, missingModel: false, detail: `${model} ready` };
  } catch (e) {
    return { ok: false, endpoint: '/api/show', status: 0, missingModel: false, detail: describeFetchError(e, timeoutMs) };
  }
}

function describeFetchError(e, timeoutMs) {
  const msg = String(e?.message || e);
  if (e?.name === 'TimeoutError' || /abort|timeout/i.test(msg)) return `timed out after ${timeoutMs}ms`;
  return `fetch failed: ${msg}`.slice(0, 200);
}

// The only two startup errors a standalone start may be retried for (T-019):
// an explicit provider.no-route, or an "Unsupported package" error, against
// the ollama provider. Anything else is final. Never route elsewhere.
export function isRetryableStartupError(text) {
  const t = String(text ?? '');
  const explicit = /provider\.no-route/i.test(t) || /Unsupported package/i.test(t);
  return explicit && /ollama|qwen4:35b-a3b/i.test(t);
}

// Read one attempt's JSONL log. workOccurred is true for any event other than
// an error: a step, a tool, text — anything that is actual work.
export function analyzeLog(text) {
  const events = [];
  for (const line of String(text ?? '').split('\n')) {
    if (!line.trim()) continue;
    let e; try { e = JSON.parse(line); } catch { continue; }
    if (e && typeof e === 'object') events.push(e);
  }
  const errorTexts = events.filter((e) => e.type === 'error').map((e) => JSON.stringify(e.error ?? e));
  const workOccurred = events.some((e) => e.type !== 'error');
  return { events, errorTexts, workOccurred };
}

// A standalone start may be retried at most twice, and only while all of
// these hold: the error is one of the two explicit ollama startup errors, no
// step, tool, text or other work occurred, git HEAD is unchanged, the
// worktree is clean, the run was not timed out, and no signal was received.
export function shouldRetryStartup({
  retries = 0,
  signalled = false,
  timedOut = false,
  workOccurred = false,
  headUnchanged = false,
  clean = false,
  errorText = '',
} = {}) {
  if (retries >= 2) return false;
  if (signalled || timedOut || workOccurred || !headUnchanged || !clean) return false;
  return isRetryableStartupError(errorText);
}