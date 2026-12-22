Status: in progress (qwen-2)

# T-024: Night Train V1/V2 comparison dashboard

## Goal
A dedicated polished local visual review page to compare the same film frames before and after each upgrade. Keep the existing dashboard intact except one link. No dependencies.

## Files this ticket may touch
- compare.html
- dashboard.html
- tools/compare.js
- test/compare.test.js

## Done when
- tools/compare.js exports the fixed frames [0,360,480,600,780,1020,1320,1500,1560,1740]. Running node tools/compare.js renders only these ten with current renderFrame into out/after/frame-NNNN.png and writes out/after/manifest.json LAST with frame numbers, ms each and revision (short git hash) and refresh timestamp. Use built-in png encoder. Never write to out/before or the main film frames. Must be import-safe. Frozen originals already exist in main out/before/frame-NNNN.png, absent in worktrees.
- compare.html served by existing tools/serve.js. A refined dark navy screening room, restrained amber highlights, system sans and monospaced timecode, compact heading Night Train with Renderer V2 label and link back. Main focus one large responsive 16:9 perfectly aligned before/after wipe, actual draggable divider with visible round grip, corner labels Original / V2. Support touch, accessible keyboard range and buttons to switch full Original / Split / V2. Filmstrip of ten thumbnails with selected highlight, frame index, seconds, previous/next and arrow keys. Show real V2 timing and revision. Load fresh images on manifest change, auto-check every 10s without losing selection, handle missing frames with honest waiting state. No dependencies or external requests. Never stretch an image when clipping. Keep image and controls together at laptop widths.
- Add one link to /compare.html in dashboard.html. Preserve player. test/compare.test.js covers exact frame set, filenames, dashboard link, control wiring and generator output metadata with offline tests, no real ten-frame render in suite.

## Test
```
node --test test/compare.test.js test/dashboard.test.js
```

## Notes from the director
Avoid extra files or features. Director will verify the live page and provide originals. Test only offline and commit.

### Send-back 1
At 1265×712 the strip is below the fold and selecting a thumbnail scrolls the top 115px off the image. For laptop widths fit header, complete 16:9 frame and controls + strip together (e.g. constrain stage width by viewport height minus ~230px, center it, keep wider strip, use compact single-line metadata, dark scrollbar). Original and V2 labels both stay visible in V2-only mode and misidentify the picture. Hide opposite label in each full mode, show both in split. Keep keyboard, touch and tests. No other changes.
