Status: in progress (qwen-1)

# T-028: Smooth the rock and break up the featureless snowy slopes

## Goal
At frame 0 the wedge beside the tunnel has hard triangular stripes and the mountains look airbrushed. Add continuous moonlit snow, fractured slate and shadow in creases.

## Files this ticket may touch
- src/slate.js
- src/valley.js
- test/slate.test.js

## Done when
- First write src/slate.js. Reusable function taking a batch of triangle faces and computing area-weighted shared unit vertex normals by exact coordinate key, with deterministic face.surface(rgb,pos,normal,depth,cam) on rock. Use vnoise from ./noise.js for 2–3 correlated scales of softly broken rock strata, shadow along fissures, fine pale snow catching on shelves and some windblown tongues up the lower bank. Give slate a visible range (at least 14 levels between highlights and shadows), avoid pure black vertical bars. RGB 0–255. Fade fine detail with depth. Keep the portal black, keep geometry and face order unchanged.
- In src/valley.js apply to the two ROCK triangles per strip from cliffFaces and the TALUS_SLAB triangles from addTalusSkirt (all triangles within each group together). No new depthTest flags. Add restrained ridged tonal detail to the existing snowy ridge surfaceFor using one extra world-locked, medium-scale noise signal (about ±6 levels, continuous not speckled) graded to blue with distance. Keep the existing ridge continuity test. No changes to lighting of unrelated objects.
- test/slate.test.js tests shared-edge agreement, unit normals, actual integrated rock shading, deterministic detail, depth fade and consistency over 3 adjacent reduced-size renders or camera positions. Existing tests unchanged. Target <1s at frame 0.

## Test
```
node --test test/slate.test.js test/smooth.test.js test/cliff.test.js test/valley.test.js
```

## Notes from the director
Read ONLY sed -n '232,271p;377,414p;674,704p' src/valley.js. Then implement. No general exploration or baseline. drawFaces automatically uses smooth shading for a face with normals and interpolates position in metres. Access via valleyFaces() which returns a cached face array. Do not read other files unless a specific test fails. Keep test output short and commit after the ticket test passes.
