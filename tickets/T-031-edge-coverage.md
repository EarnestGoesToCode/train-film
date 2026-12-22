Status: in progress (qwen-1)

# T-031: Correct edge coverage and reduce smooth-shading overhead

## Goal
Eliminate double coverage on shared diagonals and reduce waste in V2. Keep the current 2x train antialiasing, full resolution and both shutter samples.

## Files this ticket may touch
- src/smooth.js
- src/scene.js
- test/coverage.test.js

## Done when
- src/smooth.js rasterTri uses consistent top-left fill rule on all three edges for either winding. Current w*s < 0 accepts both edges at equality causing double alpha on a shared diagonal. Pixel centres shared by two adjacent triangles must be covered exactly once, no cracks. Keep perspective, depth, IDs and callback semantics. Replace per-pixel Math.hypot for interpolated near-unit normals with squared length, Math.sqrt and one reciprocal, preserve zero case. Reuse depth for iw. Avoid allocation of 9 arrays per smooth face by reusing growable scratch buffers (doubled as needed, no stale elements on shorter faces). No change to public APIs.
- src/scene.js renderLayers pass 1 is empty when inside. Skip that first clear/composite when inside. Keep pass 3 clear intact. No scene or timing change.
- test/coverage.test.js drives drawSmoothFace directly with clipped camera vertices [xc,yc,zc,wx,wy,wz,nx,ny,nz]. Split a quad along both diagonals across pixel centres, test either winding at alpha .5 on opaque black, exact coverage and IDs, continuity at 3 subpixel offsets and deterministic results after scratch resize. No change to old tests.

## Test
```
node --test test/coverage.test.js test/smooth.test.js test/shutter.test.js
```

## Notes from the director
Only read sed -n '66,109p;124,198p' src/smooth.js and sed -n '215,241p' src/scene.js. Immediately write the edits then tests. No baseline, no exploration. Commit promptly once targeted tests pass. Dispatcher runs full suite.
