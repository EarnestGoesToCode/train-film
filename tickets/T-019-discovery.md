Status: in progress (qwen-1)

# T-019: Recover from local Ollama discovery failures before startup

## Goal
OpenCode discovers models asynchronously. Five starts coincided with HTTP 500 on /api/tags, one resolved the provider 5 ms too late. Make the existing local launcher tolerate these transient failures without repeating actual work.

## Files this ticket may touch
- crew/dispatch.mjs
- crew/discovery.mjs
- test/discovery.test.js

## Done when
- In crew/dispatch.mjs replace the version-only probe with a bounded local readiness check from crew/discovery.mjs. GET http://127.0.0.1:11434/api/tags, verify exact installed model qwen4:35b-a3b, POST /api/show for it. Up to 3 attempts with short backoff, 5 s timeout per fetch, no external hosts or redirects. Report endpoint/status and short failure detail, clearly distinguish missing model. Keep worker isolation and existing review gates.
- Retry standalone OpenCode startup at most twice on an explicit provider.no-route or Unsupported package for ollama startup error ONLY if no step, tool, text or other work occurred, git HEAD unchanged, worktree clean and run not timed out. No retries after a signal or any actual work. Preserve total time cap and per-attempt evidence. Never route elsewhere. Keep this focused and small.
- Offline test/discovery.test.js covers transient 500 then success, missing model, bounded failure, startup-only retry and rejection after work using mocks. Do not run real dispatches or change settings.

## Test
```
node --test test/discovery.test.js
```

## Notes from the director
Read only crew/dispatch.mjs and these requirements. Use built-in Node APIs. Keep tool output short, test, commit and report.

### Send-back 1
Require literal equality for the full tagged name, rejecting qwen4:35b-a3b:extra (fix the suffix test). Give /api/show its own 5s signal. The child close callback drops the signal argument, so a killed child could restart. Propagate it to the retry guard and clear child after close. Require successful git status before retry. Treat unparseable nonempty log lines and mixed unrelated errors as unsafe for retry. Update the matching tests. Keep the rest unchanged.
