Status: in progress (qwen-2)

# T-020: Local single versus paired Ollama throughput measurement

## Goal
Build a small, repeatable CLI so the director can measure one request then two simultaneous requests sharing qwen4:35b-a3b on this Mac. A 128K window is 131072 tokens per request.

## Files this ticket may touch
- crew/benchmark.mjs
- test/benchmark.test.js

## Done when
- crew/benchmark.mjs, no dependencies. Run with node crew/benchmark.mjs [approxPromptTokens] (default 4096, range 256 to 130000). Use loopback POST http://127.0.0.1:11434/api/chat only, redirects disabled, model qwen4:35b-a3b, stream false, think false, options num_ctx 131072, num_predict 128 and temperature 0. Generate synthetic filler by repeating a single single-token word with a leading space, use a DIFFERENT word for each of three prompts so no substantial prompt sharing. End by asking for a long numbered list to exercise decode. No user data. No system changes.
- Warm up with a tiny request, run a single request then a Promise.all pair. Log actual prompt_eval_count, eval_count, wall time, start and finish timestamps and server decode tokens/s per request, pair combined wall tokens/s vs single wall tokens/s, clearly label wall throughput (includes prefill). Fail on API errors, missing counts, or prompt smaller than 90% of requested size. Bound request time to 20 min. Do not start when imported.
- test/benchmark.test.js verifies request options, distinct prompts, bounds and throughput arithmetic offline using Node's test runner. Keep it small.

## Test
```
node --test test/benchmark.test.js
```

## Notes from the director
Do NOT run live inference or benchmark yourself. Use only offline tests. No unrelated files needed. Commit promptly, the director runs the live benchmark.
