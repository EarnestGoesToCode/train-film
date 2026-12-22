Status: in progress (qwen-2)

# T-021: Let the benchmark wait for full 128K prompts

## Goal
Node 22 fetch has a 300s response-header deadline shorter than our 20 min deadline. Two concurrent prompts of 130,000 tokens at 624 aggregate tokens/s will exceed that before Ollama sends headers.

## Files this ticket may touch
- crew/benchmark.mjs
- test/benchmark.test.js

## Done when
- In crew/benchmark.mjs change only chat transport and related comments. Use node:http request with AbortSignal.timeout(timeoutMs), no fetch, no redirects, same fixed local endpoint, POST JSON, same nonstreaming options and 20 min total timeout. Handle request and response errors, non-2xx and invalid JSON, and preserve counts. No new dependencies.
- test/benchmark.test.js exercises success and rejection on HTTP 500 and bad JSON without live Ollama, using an injected mock request or pure response parser. Remove the misleading cached-import fetch test or make it meaningful.

## Test
```
node --test test/benchmark.test.js
```

## Notes from the director
Small focused change. Do not run benchmark, call Ollama or touch any other files. Run offline test then commit.
