Status: in progress (qwen-2)

# T-025: Round the carriage seating and brasswork

## Goal
At 29 s the close seat backs, ivory covers and brass handles look like flat rectangular cards. Give the carriage soft, tailored silhouettes and convincing three-dimensional edge highlights at the same camera and exposure. Geometry only, materials follow later.

## Files this ticket may touch
- src/rounded.js
- src/cabin.js
- src/sway.js
- test/rounded.test.js
- test/belongings.test.js

## Done when
- src/rounded.js provides reusable rounded rectangular extrusion (rounded corners in YZ, thickness in X, eased edge with at least 2 bevel rings and 4 samples per 90 degrees on near seats) and round rail/cylinder. Convex outward polygons with consistent face.normals arrays for the smooth renderer being developed independently. Keep standard face colour shading effective even without that renderer. Avoid degenerate triangles.
- In src/cabin.js use these to replace the visibly square seat backs (radius about .075 m), angular headrests (.09 m), ivory back cloth (.035 m radius), pocket corners and flat brass handles with dimensional curved shapes. Add piping around the padded inset, highlights along the tube and a narrow dark seam/shadow underneath. Respect the existing teal/ivory palette, empty aisle, warm light, bias ordering, seat-top position, portal clipping, strobe and belongings. No stray polygons or square cards protruding beyond rounded shapes. Limit extra work on seats distant from the final lens. For portal-cut fragments with changed point count drop invalid normals. In src/sway.js rotate any face.normals along with geometry, no translation.
- test/rounded.test.js checks geometry, unit normals, rotation, actual use in seats and stability across three reduced-size adjacent frames near 29s. No edits to old tests or film timing. Keep full 720p frame at 1740 under 2s. Browser-safe, no libraries, avoid unrelated reading.

## Test
```
node --test test/rounded.test.js test/carriage.test.js test/belongings.test.js
```

## Notes from the director
### Send-back 1
The first attempt read files for 90 minutes and wrote nothing. THIS REPLACES the geometry requirements above. T-023 now merged. Keep under 900 total faces. In src/rounded.js make ONE rounded convex YZ polygon at fixed X with 4 arc segments per corner, outward -X winding. Use a face.surface(rgb,pos,normal,depth,cam) callback on it for a soft bevel highlight and dark edge over ~.025m, via distance to edges in local YZ. Supply face.normals all [-1,0,0] to enable it. Do not add rings or cylinders. In src/cabin.js replace existing -X front shapes (back, ivory, pocket, padded inset and brass bar) with these, round the visible headrest silhouette too. Remove square corners protruding behind them. Don't touch sway.js if unnecessary. No need for any code outside these files. Keep existing tests intact. Add test/rounded.test.js for geometry, shading and actual cabin use across 3 successive times t=29,29+1/60,29+2/60. 
FIRST action write src/rounded.js. Read only src/cabin.js lines 475–556 and 89–100 via sed. Then edit and test. No need to read renderer, mesh, timeline, tests, or other files. Do not explore or run a baseline. Limit total output to 3000 tokens. Commit promptly after the ticket command succeeds.

### Send-back 2
337 passed. One obsolete geometry assertion at test/belongings.test.js:310 assumes all cabin polygons are triangles/quads. This test file is now authorized. Keep that assertion for every original face. For rounded faces explicitly marked in rounded.js only, require 3–20 vertices, one unit normal per point and convex winding. Retain finite, <900 and strap checks. The preview shows square boxes behind curved headrests: in cabin.js shrink the new 0.4 half-width headrest box to 0.308 to hide its corners and delete unused capBevel. In src/sway.js inverse-transform the pos argument of the rounded surface callback back to local coordinates (undo roll/lift with s.cos/s.sin/s.y0/s.lift) so highlights stick. Add a test in test/rounded.test.js comparing a shaded point before/after sway. Only read the targeted line ranges, make edits immediately and run ticket command then commit. No more exploration.
