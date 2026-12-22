Status: in progress (qwen-2)

# T-025: Round the carriage seating and brasswork

## Goal
At 29 s the close seat backs, ivory covers and brass handles look like flat rectangular cards. Give the carriage soft, tailored silhouettes and convincing three-dimensional edge highlights at the same camera and exposure. Geometry only, materials follow later.

## Files this ticket may touch
- src/rounded.js
- src/cabin.js
- src/sway.js
- test/rounded.test.js

## Done when
- src/rounded.js provides reusable rounded rectangular extrusion (rounded corners in YZ, thickness in X, eased edge with at least 2 bevel rings and 4 samples per 90 degrees on near seats) and round rail/cylinder. Convex outward polygons with consistent face.normals arrays for the smooth renderer being developed independently. Keep standard face colour shading effective even without that renderer. Avoid degenerate triangles.
- In src/cabin.js use these to replace the visibly square seat backs (radius about .075 m), angular headrests (.09 m), ivory back cloth (.035 m radius), pocket corners and flat brass handles with dimensional curved shapes. Add piping around the padded inset, highlights along the tube and a narrow dark seam/shadow underneath. Respect the existing teal/ivory palette, empty aisle, warm light, bias ordering, seat-top position, portal clipping, strobe and belongings. No stray polygons or square cards protruding beyond rounded shapes. Limit extra work on seats distant from the final lens. For portal-cut fragments with changed point count drop invalid normals. In src/sway.js rotate any face.normals along with geometry, no translation.
- test/rounded.test.js checks geometry, unit normals, rotation, actual use in seats and stability across three reduced-size adjacent frames near 29s. No edits to old tests or film timing. Keep full 720p frame at 1740 under 2s. Browser-safe, no libraries, avoid unrelated reading.

## Test
```
node --test test/rounded.test.js test/carriage.test.js test/belongings.test.js
```

## Notes from the director
The smooth renderer is on another branch. Build geometry that also works with the existing renderer. Focus on visible curvature, contrast and depth in the nearest two seat backs. Do not change other modules. Commit promptly.
