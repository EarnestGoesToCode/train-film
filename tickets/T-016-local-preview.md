Status: in progress (qwen-2)

# T-016: Keep the player and dashboard local to this Mac

## Goal
Shipping check: node tools/serve.js was blocked because its default listen address exposes the entire private checkout to the network. Keep the existing built-in server and CLI and bind it to IPv4 loopback only.

## Files this ticket may touch
- tools/serve.js
- test/local-preview.test.js

## Done when
- Bind the existing server to 127.0.0.1 only. Print its actual loopback URL. Keep port argument, default 8080, MIME types, index route, dashboard and asset paths working. No new dependencies, no changes to film, no external network activity. Avoid exposing hidden directories like /.git or /.crew in requests. Do not leave any server running.
- New regression test verifies loopback binding and hidden path exclusion without requiring network access in the sandbox. Keep imports side-effect free. Run ./test.sh and commit immediately.
- Only the files listed above change. Include tests in the listed test files. Run the complete suite and report results.

## Test
```
./test.sh
```

## Notes from the director
Read BRIEF.md. No dependencies, no Node in src, no Math.random. Seconds and fractional frames throughout. Use existing helpers. No question tool. Commit when green, then report concisely.
