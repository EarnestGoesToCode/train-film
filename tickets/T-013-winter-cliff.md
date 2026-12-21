Status: in progress (qwen-1)

# T-013: Anchor the cliff snow and restore night depth

## Goal
Polish round 1. In frames 189–663, three rows of floating white slabs distract from the tunnel and the distant ridge is brighter than the train. Make the cliff craggy, cold and grounded.

## Files this ticket may touch
- src/valley.js
- test/cliff.test.js

## Done when
- Replace ledgeFaces' evenly spaced unsupported 6–14 m deep horizontal white rectangles. Build irregular connected rock outcrops rooted in cliff: vary elevations 8..76 m, correlated broken runs, projecting 1..5 m with tapered dark rock undersides descending 3..10 m to wall, and thin jagged blue snow crusts 0.25..0.9 m thick. No shelves across portal zone |z|<9, y=26..45. Make these visible from below as well as above. Cap all snow material highlights via valleyShade so no clipped white or cyan patches, aim for [112,146,185] on lit ledges. Add visible vertical crevices and fine irregular snow seams in the dark cliff.
- In opening shot the left corner is a 90 degree box sitting in water. Break silhouette of cliffReturn using stepped tapered rock spurs and sloping snowy talus at its base. Ground cliff in a snowbank with clustered dark firs and varied ice edge at its foot. Sightline to tunnel must stay clear. Continue the return to meet existing edge with no sky leaks. 
- Tone down the distant ridge snow, particularly as the camera descends. Stronger atmospheric blue haze, clearly separated dark, mid and pale layers, no washed-out flat white bands. Add several shaded ridged facets through snow, vary heights across width, preserve moon and leave contrast for snow and headlight. No unbounded loops. Keep existing tests. 
- Tests for supported outcrops, variable height, portal clearance, no overexposed mountain/shelf pixels when rendering terrain alone, changing yet stable three consecutive frames near 5s. Preserve full-frame render budget. Commit promptly once green.
- Only the files listed above change. Include tests in the listed test files. Run the complete suite and report results.

## Test
```
./test.sh
node render.js --frame 284
```

## Notes from the director
Read BRIEF.md. No dependencies, no Node in src, no Math.random. Seconds and fractional frames throughout. Use existing helpers. No question tool. Commit when green, then report concisely.

### Send-back 1
The ledges are fixed. One issue remains at frame 284: cliffReturn still has a vertical 90-degree corner rooted at (0,0,-55) and addFootBank ends in a separate ruler-straight black line. Wrap a continuous irregular fan of large shaded rock buttresses around this corner: extend from z=-85 to z=-12, x=-50..+18 at base, receding to x<=0 at summit; stagger heights 10–76 m, sloping faces with broken diagonal snow caps. Cover the vertical join and tie into the bank. Replace the separate dark lip with a shore sloping from the bank to y=0 at varying z (±5m). Leave portal clear, don't touch the rest. Test geometry, run suite and commit.

### Send-back 2
Regression at 284: the independent random xOut quads are 13 disconnected black planks projecting into open water. Eliminate independent slabs. Make a single continuous, low sloping talus skirt tied to both walls. Use a shared sequence of (base x,z → wall x,z at height h) profiles e.g. (-55,-68→-55,-55 h9), (-30,-70→-30,-55 h15), (-12,-73→-12,-55 h24), (4,-70→-4,-55 h32), (13,-57→-2,-52 h35), (14,-42→-2,-42 h22), (10,-29→-2,-29 h13), (3,-14→-1,-14 h5). Triangulate each adjoining pair with shared vertices, normals outward toward +X or -Z and up. Lighter slate with snow streaks. No detached quads. Supersede the last fan-specific tests with connectedness/positive-up normals, profile bounds and portal clearance. Preserve the new sloped shore and original cliff tests. Commit after tests.
