Status: in progress (qwen-1)

# T-023: Renderer V2 smooth shading and natural mountain ridges

## Goal
Eliminate the obvious vertical striped triangles in the opening mountains with reusable perspective-correct smooth shading. Keep the film's timing, palette, no dependencies and flat path for untagged faces.

## Files this ticket may touch
- src/render3d.js
- src/smooth.js
- src/valley.js
- test/smooth.test.js

## Done when
- src/render3d.js plus src/smooth.js support optional face.normals (one unit vector per point) on convex faces. Clip attributes at near plane, triangulate as fan, interpolate 1/z, world position and normal perspective-correctly at pixel centres, normalize normal, use existing shade(face,normal,position,depth). Preserve culling, face IDs, sortBias, alpha and old fast path. No per-pixel array churn for interpolation. Support optional face.surface(rgb,position,normal,depth,cam) returning RGB after shading for future materials.
- A reusable per-pixel z-buffer for opted-in opaque triangles (face.depthTest true) within a drawFaces call. Use it for ridges. Keep other legacy painter layers and overlays intact. No changes to public drawFaces arguments.
- In src/valley.js ridgeFaces() remove per-triangle random tints, use smooth shared vertex normals, increase silhouette detail (about 4-6m spacing instead of 12), soften the hard snowline with shaped mountain snow gradients and subtle continuous world-space variation. Avoid abrupt brightness steps, vertical stripes and repetition. Keep three blue receding layers, moon visible, dark valley. Review frame 0. Aim for a clearly visible improvement across the entire mountain range.
- test/smooth.test.js covers interpolation and smooth gradient, crossing depth order independent of input order, IDs and near clipping, real ridge integration and stable three adjacent small renders. No edits to existing tests. Keep full frame under 2s on this machine.

## Test
```
node --test test/smooth.test.js test/valley.test.js test/render3d.test.js
```

## Notes from the director
Read only the relevant functions. Focus on the integrated ridge improvement. Use only deterministic browser-safe JS. Commit the ticket, do not run other workers.
