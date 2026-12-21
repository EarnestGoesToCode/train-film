Status: in progress (qwen-2)

# T-010: Frost, breath fog and a transparent window crossing

## Goal
Make the chosen window look like real glass as the camera approaches, then reveal the frozen night through the opposite panes with soft moving reflections.

## Files this ticket may touch
- src/glass.js
- src/scene.js
- test/glass.test.js

## Done when
- Add a bounded glass pass in scene.js after train drawFaces and BEFORE near truss, using the layer, ids, faces and 2x cam. Work only on visible glass. Keep windows attached to swaying coach via existing coachSway transform. Add glass:false option to renderLayers for tests. No change to camera or other geometry. 
- For visible interior night panes (f.night), use face ids to respect occlusion and wall-local coordinates for stable detail. Cool blue pre-tunnel exterior with blurred rushing silhouettes, faint diagonal reflection and softly lit irregular breath condensation. Add delicate ice crystals branching inward around the edges and a creeping granular rim (~4–12% pane width) growing over time via smooth value noise. Keep centres clear. Stop moving exterior light at 28s, centre near black by 28.7s, only very faint edge frost and warm light reflections remaining. Avoid opaque white outlines, shimmer or hard masks.
- Selected opening on -Z wall has no pane geometry. From outside project a transparent reflection and amber inner glow over the existing view through that 1.48x1.28 m aperture, with frost around its exact edges and a soft fog patch. Keep coat/table visible. Fade reflection smoothly to zero as lens crosses the last 0.55 m. Respect roll and perspective, no overlay on the surrounding wall or seats once inside. Focus on the view from 22 to 27s. Avoid per-pixel arrays or full-screen noise when no pane projects.
- Tests for visible and localized contribution vs disabled, centre/edge contrast, near-black centre after tunnel, determinism and three consecutive frames at 24s and 26s with nonzero smooth changes. Preserve existing tests and keep 720p time <1s. Commit when green.
- Only the files listed above change. Include tests in the listed test files. Run the complete suite and report results.

## Test
```
./test.sh
node render.js --frame 1440
```

## Notes from the director
Read BRIEF.md. No dependencies, no Node in src, no Math.random. Seconds and fractional frames throughout. Use existing helpers. No question tool. Commit when green, then report concisely.

### Send-back 1
Your two source files are preserved in f115df1. Write the required test/glass.test.js FIRST. Then fix the bay rectangle: at present drawBayGlass shades the entire screen bounding box even outside the swaying aperture and before the train emerges. Skip bay before 18s, and compute actual local UV coordinates via ray-plane intersection or inverse projected quad, rejecting u,v outside 0..1. Reuse for interior panes to keep frost anchored. Keep face id test. Run tests and commit immediately, no extra probes beyond the ticket.

### Send-back 2
The projection fix is preserved in 2d927fb. Only remaining task for this run: create test/glass.test.js. Use small (e.g. 320x180) renderLayers comparisons at 24s and 26s with glass true vs false, localized differences, edge vs centre, determinism, three adjacent samples and tunnel darkening. No more source edits or open-ended investigation. Run ./test.sh, then immediately commit the test.
