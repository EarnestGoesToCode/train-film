Status: in progress (qwen-1)

# T-018: Give both local workers a 128K OpenCode window

## Goal
Keep each worker's growing history manageable when sharing the local Qwen model. Use OpenCode 2.4.5's own model limits and automatic compaction.

## Files this ticket may touch
- crew/config/opencode/opencode.json
- test/worker-context.test.js

## Done when
- In crew/config/opencode/opencode.json, use the documented plural providers → ollama → models → qwen4:35b-a3b → limit, with context and input each 131072. Use top-level compaction with auto true, buffer "20%", keep.tokens 20000. Preserve existing model, isolation policies and other settings. No changes to system Ollama, no new dependencies.
- test/worker-context.test.js reads the config and asserts those values, both worker model and configured model match, and only Ollama is allowed. Small offline node:test cases.

## Test
```
node --test test/worker-context.test.js
```

## Notes from the director
Do only this small change and commit promptly. No inference tests or CLI calls, I will check the live settings. Do not read unrelated files.
