Status: in progress (qwen-1)

# T-026: Shape the locomotive and light the midnight enamel

## Goal
Give the flat navy engine and passenger cars depth, curves and moving highlights, especially at frame 780 and 1020. Retain physical motion and film palette.

## Files this ticket may touch
- src/train.js
- src/enamel.js
- test/enamel.test.js

## Done when
- In src/train.js replace the rectangular cab roof and hard coach roof shoulders with continuous rolled profiles (at least 6 arc spans per visible shoulder, smooth normals). Round the front nose edges, add recessed, layered circular headlamp bezel at the beam origin and flanged wheels with 24+ sides, steel rims, inset hubs and actual bogie suspension detail. Preserve the portal, gaps, window cutout, stripe and cabin. No stray faces or crude triangles.
- src/enamel.js reusable deterministic enamel/steel shading on visible train panels. Design broad graduated sky reflection on upper panels, soft dark occlusion below the sills, slim cool highlights on curved edges and subtle brushed machining. Anchored to local train coordinates, no screen-space noise. Vary highlights with view and surface normal. Match existing train-finish midtone probes. Use face.normals + face.surface(rgb,pos,normal,depth,cam) for small curved sections where useful. For large walls prefer 8–14 horizontal gradient bands or other efficient treatment: avoid costly 2x per-pixel work on hidden walls. Preserve sort and winding. No Node imports or changes to old tests.
- test/enamel.test.js tests curved sections, real material response, and three adjacent small renders around 13 s for deterministic smooth motion. Check one 720p frame at 780 under 2s. Keep changes focused. Do not write scratch images in git. 

## Test
```
node --test test/enamel.test.js test/train-finish.test.js test/crossing.test.js
```

## Notes from the director
The locomotive in V1 looks like a flat blue rectangle. Aim for visible highlights and depth, especially its leading end. Keep tool output short. Commit once targeted tests pass. The dispatcher runs the full suite.

### Send-back 1
Your enamel.js is committed, but train.js and test/enamel.test.js are untouched. Complete only that integration and test now. Use at most 2 short reads before editing. Read via sed -n '159,173p;252,270p;290,305p;327,340p;373,398p;452,459p;484,510p' src/train.js and grep exports in enamel.js. Edit immediately. Use 6 spans for shoulders, 24-sided wheel discs, use existing suspension, add a circular lamp and rounded nose and connect the wallBands/steel/enamel helpers. Face properties pts, colour, normals, surface. Test actual trainFaces at t=13 ±1/60 and material response. No baseline or further exploration, do not read other modules. Only inspect errors on failing targeted tests. Commit promptly. The dispatcher will run the suite.

### Send-back 2
At 780 the nose and roof still look square. The new arcs are INSIDE the untrimmed boxes. Edit only src/train.js engineFaces (~lines 494–576) and test/enamel.test.js. Trim the last wall bands, stripe and rails to nx-0.34. Start the +X endcap at z=-HALF_W+0.34. Shape the top edge to the 6 nose arc points. For the cab roof use the actual rolled outline on the end caps, stop its near wall at y=36.25 and top at z=-0.95 so cabRoofRoll is exposed. No stray corners or gaps. Test that no original square corners survive at t=13, keep all existing tests. Use sed on these ranges only, edit immediately, narrow tests then commit. No further exploration.
