Status: in progress (qwen-1)

# T-032: Make Night Train comparisons reproducible on a clean checkout

## Goal
A clean clone has no ignored out/before images. Give the film dashboard one reproducible setup command and show the original and V2 render times.

## Files this ticket may touch
- tools/benchmark-film.js
- compare.html
- test/benchmark-film.test.js

## Done when
- FIRST create tools/benchmark-film.js. Node-only, CLI runs node tools/compare.js in the current checkout for V2. When original images are missing, first obtain the fixed original using git archive 7f9cfeb48c77ddf3810a7d8a3f0dce9ee8a2f35a restricted to package.json, src and tools/compare.js. Extract in an isolated mkdtemp folder with tar, run its own node tools/compare.js there (writes out/after and manifest revision unknown), set the copied manifest revision to 7f9cfeb. Only install missing PNGs/manifest into out/before, exclusive creation, never overwrite originals. Clean up only your temporary folder. Do not touch other files, worktrees, git state or networks. Helpful error for missing git history. Guard CLI so import is inert. Reuse COMPARE_FRAMES and frameFileName exports from ./compare.js.
- In compare.html fetch the original manifest if available and show original ms → V2 ms for the selected frame and signed percentage change. Keep current metadata, ten frames, modes and layout. Handle missing baseline gracefully and name node tools/benchmark-film.js in empty/error state only.
- test/benchmark-film.test.js covers baseline pinned id, non-overwrite with temporary fixtures, timing calculation or markup wiring, no dependency on existing out/ files. Do not change tools/compare.js or prior tests.

## Test
```
node --test test/benchmark-film.test.js test/compare.test.js
```

## Notes from the director
Do not run the real generator in your worker folder. I will verify it in a temporary checkout. Start by writing the CLI. For UI read only sed -n '518,623p' compare.html. Avoid other files unless tests fail. Commit after narrow tests.
