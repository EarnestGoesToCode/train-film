Status: open

# T-002: Finish the rename, and two dispatcher defaults

## Goal
The lead role is the director everywhere except three places the sync could
not reach, because the director does not write code. Finish it, and fix two
dispatcher defaults that cost real time on the last film. No behaviour
changes beyond points 3 and 4.

Dispatch this after T-001 has merged. It shares no file with T-001.

## Files this ticket may touch
- crew/dispatch.mjs
- tools/preview.js
- dashboard.html

## Spec
1. **Comments.** Every remaining "boss" in `crew/dispatch.mjs` and
   `tools/preview.js` becomes "director". Comments only.
2. **The dashboard title.** `dashboard.html`'s `<title>` still says
   "Lighthouse dashboard", carried over from the film this engine came
   from. Make it "Night train dashboard". Change nothing else in the file —
   its Director block is correct and its test must keep passing.
3. **`CREW_MINUTES` defaults to 90, not 60.** Sixty minutes repeatedly cut
   a worker off before it could commit, so every dispatch had to pass 90 by
   hand. Make 90 the default.
4. **The model becomes configurable.** `const MODEL = 'ollama/qwen4:35b-a3b'`
   becomes `const MODEL = process.env.CREW_MODEL || 'ollama/qwen4:35b-a3b'`.
   The default is unchanged. This is what lets a future run put one worker
   on a smaller model so two can fit in memory at once.

## Done when
- `./test.sh` passes with no failures.
- `grep -rin '\bboss\b' AGENTS.md CLAUDE.md KICKOFF.txt README.md BRIEF.md
  NEW-FILM.md crew/ dashboard.html src/ tools/ render.js index.html` finds
  nothing. Paste the output in your report. tickets/ is excluded on
  purpose: old tickets are history.
- `node -e "console.log(require('fs').readFileSync('crew/dispatch.mjs','utf8').match(/CREW_MINUTES \|\| \d+/)[0])"`
  prints 90.
- `node crew/dispatch.mjs` with no arguments still prints its usage line and
  exits non-zero. Say what it printed.
- `grep -c 'Night train dashboard' dashboard.html` prints 1.

## Test
```
./test.sh
grep -rin '\bboss\b' AGENTS.md CLAUDE.md KICKOFF.txt README.md BRIEF.md NEW-FILM.md crew/ dashboard.html src/ tools/ render.js index.html
```

## Notes from the director
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
- Commit as soon as the suite passes, then report.
