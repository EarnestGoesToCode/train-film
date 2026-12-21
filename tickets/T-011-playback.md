Status: in progress (qwen-1)

# T-011: Full-duration live player, dashboard timing and reliable test runs

## Goal
Finish the public playback controls and timing. The suite now runs many render tests simultaneously, which interferes with the 25 ms vignette check: 7.6 ms alone vs 29.5 ms under load.

## Files this ticket may touch
- index.html
- src/player.js
- dashboard.html
- render.js
- test.sh
- test/playback.test.js

## Done when
- Retitle index.html and its visible heading Night Train. Tasteful restrained typography, legible responsive transport below 16:9 canvas with accessible labels. Keep existing player hooks and module script. Live canvas continues to use renderFrame and elapsed clock, loops at DURATION, scrub.max derived from FRAMES-1 at runtime, seeking while paused must reach precise requested frame including last. Provide unobtrusive link to rendered out/film.mp4 and one to dashboard.html. Keep browser modules local only.
- Import FPS from ./src/film.js in dashboard.html instead of stale hardcoded 30. render.js --stills must use FPS/FRAMES to show the four beats and ending at 0, 7, 17, 24 s and FRAMES-1. Keep --all, --frame and progress working. Bound ffmpeg -frames:v to FRAMES so stale frames beyond film end are ignored.
- In test.sh use node --test --test-concurrency=3 to avoid wall clock contention. Keep every test and speed threshold unchanged. New tests for player timing, scrub range, correct title, dashboard timing import and still selection. Run suite and commit promptly.
- Only the files listed above change. Include tests in the listed test files. Run the complete suite and report results.

## Test
```
./test.sh
node render.js --stills
```

## Notes from the director
Read BRIEF.md. No dependencies, no Node in src, no Math.random. Seconds and fractional frames throughout. Use existing helpers. No question tool. Commit when green, then report concisely.
