#!/usr/bin/env node
// T-020: local single versus paired Ollama throughput measurement.
//   node crew/benchmark.mjs [approxPromptTokens]
// approxPromptTokens is an integer in [256, 130000], default 4096.
//
// The script warms up with a tiny request, sends one request on its own, then
// two at once (Promise.all), all as loopback POSTs to
// http://127.0.0.1:11434/api/chat with redirects disabled, and prints per
// request: prompt_eval_count, eval_count, wall time, start and finish
// timestamps, and server decode tokens/s. Then it prints the pair combined
// wall tokens/s next to the single wall tokens/s, labelled as wall
// throughput (includes prefill).
//
// Prompts are synthetic: one single-token word repeated with a leading
// space, a different word per prompt so no two prompts share substantially,
// ending with a request for a long numbered list to exercise decode. No user
// data is sent, nothing on the system is changed, and there are no
// dependencies. Importing this file does nothing: the CLI runs only when
// this file is the entry point.
import { request as nodeHttpRequest } from 'node:http';

export const API_URL = 'http://127.0.0.1:11434/api/chat';
export const MODEL = 'qwen4:35b-a3b';
export const NUM_CTX = 131072; // the 128K window, tokens per request
export const NUM_PREDICT = 128;
export const TEMPERATURE = 0;
export const DEFAULT_TOKENS = 4096;
export const MIN_TOKENS = 256;
export const MAX_TOKENS = 130000; // keeps prompt plus template inside NUM_CTX
export const REQUEST_TIMEOUT_MS = 20 * 60 * 1000; // 20 minutes per request
export const MIN_PROMPT_FRACTION = 0.9; // fail below 90% of the requested size
export const WARMUP_TOKENS = MIN_TOKENS;

// One single-token word per request, so no two prompts share a substantial
// prefix: warmup, single, pair-a, pair-b.
export const FILLER_WORDS = ['bench', 'sample', 'ticker', 'signal'];

// The prompts end by asking for a long numbered list, so decode runs until
// num_predict cuts it off.
export const LIST_REQUEST = '\n\nNow reply with only a numbered list from 1 to 1000, one item per line.';

// Synthetic filler: one word repeated with a leading space, roughly one
// token per repetition.
export function filler(word, approxTokens) {
  return ` ${word}`.repeat(Math.max(1, Math.round(approxTokens)));
}

export function buildPrompt(word, approxTokens) {
  return filler(word, approxTokens) + LIST_REQUEST;
}

// The exact body sent to /api/chat for one request.
export function requestBody(approxTokens, word) {
  return {
    model: MODEL,
    stream: false,
    think: false,
    options: { num_ctx: NUM_CTX, num_predict: NUM_PREDICT, temperature: TEMPERATURE },
    messages: [{ role: 'user', content: buildPrompt(word, approxTokens) }],
  };
}

export function parseArgs(argv) {
  if (argv.length > 1) throw new Error('usage: node crew/benchmark.mjs [approxPromptTokens]');
  if (argv.length === 0) return DEFAULT_TOKENS;
  const tokens = Number(argv[0]);
  if (!Number.isInteger(tokens) || tokens < MIN_TOKENS || tokens > MAX_TOKENS)
    throw new Error(`approxPromptTokens must be an integer in [${MIN_TOKENS}, ${MAX_TOKENS}], got "${argv[0]}"`);
  return tokens;
}

// Server decode tokens per second from the response's eval_duration (ns);
// null when the duration is missing or not positive.
export function decodeTokensPerSec(evalCount, evalDurationNs) {
  if (!Number.isFinite(evalDurationNs) || evalDurationNs <= 0) return null;
  return evalCount / (evalDurationNs / 1e9);
}

// Wall tokens per second: all tokens, prefill included, over wall seconds.
export function wallTokensPerSec(totalTokens, wallMs) {
  if (!Number.isFinite(wallMs) || wallMs <= 0) return null;
  return totalTokens / (wallMs / 1000);
}

// Checks one response and turns it into a record. Fails on missing counts or
// a prompt under 90% of the requested size.
export function summarize({ label, requestedTokens, response, startedMs, finishedMs }) {
  const promptEvalCount = response?.prompt_eval_count;
  const evalCount = response?.eval_count;
  if (!Number.isInteger(promptEvalCount) || promptEvalCount < 0)
    throw new Error(`${label}: missing prompt_eval_count`);
  if (!Number.isInteger(evalCount) || evalCount < 0)
    throw new Error(`${label}: missing eval_count`);
  if (promptEvalCount < requestedTokens * MIN_PROMPT_FRACTION)
    throw new Error(`${label}: prompt_eval_count ${promptEvalCount} is below 90% of the requested ${requestedTokens}`);
  const wallMs = finishedMs - startedMs;
  return {
    label,
    requestedTokens,
    promptEvalCount,
    evalCount,
    startedAt: new Date(startedMs).toISOString(),
    finishedAt: new Date(finishedMs).toISOString(),
    wallMs,
    decodeTokensPerSec: decodeTokensPerSec(evalCount, response.eval_duration),
    wallTokensPerSec: wallTokensPerSec(promptEvalCount + evalCount, wallMs),
  };
}

// One loopback POST to the fixed endpoint with a hard time limit. Uses
// node:http rather than fetch: fetch enforces a 300 s response-header
// deadline that two 130k-token prompts can exceed before Ollama sends
// headers, and node:http does not follow redirects, so there are none to
// disable. Throws on any transport failure, non-2xx status or invalid
// JSON. The `request` transport is injectable for offline tests.
export async function chat(body, { timeoutMs = REQUEST_TIMEOUT_MS, request = nodeHttpRequest } = {}) {
  const payload = JSON.stringify(body);
  let statusCode;
  let bodyText;
  try {
    ({ statusCode, bodyText } = await new Promise((resolve, reject) => {
      const req = request(API_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(payload),
        },
        signal: AbortSignal.timeout(timeoutMs),
      }, (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { text += chunk; });
        res.on('error', reject);
        res.on('end', () => resolve({ statusCode: res.statusCode, bodyText: text }));
      });
      req.on('error', reject);
      req.end(payload);
    }));
  } catch (err) {
    throw new Error(`request to ${API_URL} failed: ${err?.message ?? err}`);
  }
  if (statusCode < 200 || statusCode >= 300) {
    throw new Error(`API error: HTTP ${statusCode} from ${API_URL}${bodyText ? `: ${bodyText.slice(0, 200)}` : ''}`);
  }
  try {
    return JSON.parse(bodyText);
  } catch {
    throw new Error(`API error: invalid JSON from ${API_URL}: ${bodyText.slice(0, 200)}`);
  }
}

async function runOne(label, tokens, word) {
  const startedMs = Date.now();
  const response = await chat(requestBody(tokens, word));
  const finishedMs = Date.now();
  return summarize({ label, requestedTokens: tokens, response, startedMs, finishedMs });
}

const fmt = (n) => (Number.isFinite(n) ? n.toFixed(1) : 'n/a');

function describe(s) {
  return [
    `${s.label}: prompt_eval_count=${s.promptEvalCount} eval_count=${s.evalCount}`,
    `  wall=${s.wallMs} ms  start=${s.startedAt}  finish=${s.finishedAt}`,
    `  server decode: ${fmt(s.decodeTokensPerSec)} tok/s`,
    `  wall throughput (includes prefill): ${fmt(s.wallTokensPerSec)} tok/s`,
  ].join('\n');
}

async function main(tokens) {
  console.log(`benchmark: ${tokens} approx prompt tokens per request, model ${MODEL}`);
  console.log(`endpoint ${API_URL}, num_ctx ${NUM_CTX}, num_predict ${NUM_PREDICT}, temperature ${TEMPERATURE}`);

  // Warm up: a tiny request that loads the model. Not part of the comparison.
  console.log(describe(await runOne('warmup', WARMUP_TOKENS, FILLER_WORDS[0])));

  // One request on its own.
  const single = await runOne('single', tokens, FILLER_WORDS[1]);
  console.log(describe(single));

  // Two at once, sharing the model.
  console.log('pair: two requests at once');
  const pairStartMs = Date.now();
  const [pairA, pairB] = await Promise.all([
    runOne('pair-a', tokens, FILLER_WORDS[2]),
    runOne('pair-b', tokens, FILLER_WORDS[3]),
  ]);
  const pairWallMs = Date.now() - pairStartMs;
  console.log(describe(pairA));
  console.log(describe(pairB));

  const pairTotal = pairA.promptEvalCount + pairA.evalCount + pairB.promptEvalCount + pairB.evalCount;
  console.log(`pair: wall=${pairWallMs} ms, ${pairTotal} tokens total`);
  console.log(`pair combined wall throughput (includes prefill): ${fmt(wallTokensPerSec(pairTotal, pairWallMs))} tok/s`);
  console.log(`single wall throughput (includes prefill): ${fmt(single.wallTokensPerSec)} tok/s`);
}

// The CLI only runs when this file is the entry point, never when imported.
if (process.argv[1] && process.argv[1].endsWith('benchmark.mjs')) {
  let tokens;
  try {
    tokens = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`benchmark: ${err.message}`);
    process.exit(2);
  }
  main(tokens).catch((err) => {
    console.error(`benchmark: ${err.message}`);
    process.exit(1);
  });
}