Status: in progress (qwen-2)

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

## Spec
1. **Comments.** The remaining "boss" in `tools/preview.js` becomes
   "director". A comment only. `crew/dispatch.mjs` was already done by the
   director by hand, as was the dashboard title.
2. Change the CREW_MINUTES fallback from 60 to 90 in crew/dispatch.mjs.
   Keep the environment override. There is no other default to change.
   NEW-FILM.md is absent in this checkout. Omit it from grep and expect
   exit 1 with no matches. Do not create it.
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
