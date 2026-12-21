Status: in progress (qwen-1)

# T-003: One drone move through a moving train window

## Goal
Solve the high-risk pass-through now. Build a rough but readable locomotive, coaches and empty compartment with actual apertures. The camera and all faces share one world from the first frame to the last. Landscape, bridge, light effects, finishing details and snow are later tickets.

## Files this ticket may touch
- src/timeline.js
- src/train.js
- src/cabin.js
- src/scene.js
- test/crossing.test.js

## Done when
- World metres, rail along +X at y=32, z=0. Export noseX(t) from timeline.js, 20*(t-6), and coachX(t) = noseX(t)-32, the centre of the selected first coach. The nose exits a future portal at x=0 at 6s. Clip the train at x=0 for now, nothing visible earlier. Give the engine a distinctive sloping or rounded cab, roof, dark steel blue body, wheel bogies, paired cab panes and bright lamp. Engine length 20 m then four 20 m coaches on 21 m pitch, width 3.2 m. Give each a curved or bevelled snowy roof, dark sill, bogies, slim stripe and nine framed amber window bays at 2 m pitch centred on local x=0. Avoid a luminous solid bar.
- Export trainFaces(t) and cabinFaces(t) from the respective modules. Use mesh faces and drawFaces via scene.js at 2x, preserving ids and existing switches. Actual opening on -Z side centred at [coachX(t),34.4,-1.6], clear width 1.48 m and height 1.28 m. Build walls from strips around openings. No solid box through the cabin. Through glass see into the same warmly lit compartment well before entry. Use emissive materials via a shade wrapper for lit surfaces. No opaque pane in path, no screen dissolve or disappearing shell. Split long faces for painter order. Interior has a continuous floor at y=33, warm ceiling at y=35.85, both walls with windows, end door at local x=9.9, paired rows of empty teal or russet seat backs/cushions facing along X either side of a clear aisle, warm strip lights. Keep entry bay clear. Block in attractive contrasting warm materials and shadows. Detailed dressing follows later.
- Reshape cameraAt keeping all current tests green. Use smoothly interpolated positions and yaw/pitch (C1 cubic Hermite or similar, no stops or snap turns). Vertical FOV about 50-60. At t=0 start near [130,76,-180] looking at [52,45,0] with the tunnel on the left, sky above. At 6s near [70,49,-85] aimed close to portal. At 10s near [116,39,-34] looking at engine, then arc to its side, e.g. at 13s [143,35,-16] aiming at [135,34,0]. From 13 to 22s lose 24 m along the train to let bays pass as drone closes, aiming straight at the chosen bay by 22s from [coachX,34.4,-5.5]. From 22 to 25.5s match X exactly, moving smoothly through z=-1.6 at 25.5s. Continue to z=0 by 27.6s. Rotate smoothly from +Z into +X as it enters, ending looking down aisle at seated eye level with gentle float. Avoid spline overshoot, clipping seats and abrupt speed changes. Smoothly ramp exposure from blue to amber during 23-27s. No hard switches during crossing. Far windows should show night outside until 28s then darken to black within 0.7s.
- Tests at FPS-derived times verify train timing and no early train, lens within 0.05 m of opening centre at 25.5s, crossing from outside to inside, settled inside facing +X at 28s, adjacent camera forward vectors dot >0.999 across whole film. Render three consecutive frames around entry at 320x180, assert nonempty lit cabin and mean absolute RGB delta under 12 between neighbours, repeatability and different bytes. Report timings.
- Only the files listed above change. Include tests in the listed test files. Run the complete suite and report results.

## Test
```
./test.sh
node render.js --frame 1530 && node render.js --frame 1710
```

## Notes from the director
Read BRIEF.md. No dependencies, no Node in src, no Math.random. Seconds and fractional frames throughout. Use existing helpers. No question tool. Commit when green, then report concisely.

### Send-back 1
The run timed out. Your timeline, train and cabin were preserved in 33e37d0. Keep those, no redesign. Finish scene.js wiring and test/crossing.test.js FIRST. Render the cabin only after it emerges (clip against x=0). Night panes must be visible on both sides inside. Reverse winding of the four exterior -Z wall strips and stripe (currently +Z). Keep 6 seat rows. Close the end around the door. Use the shade wrapper to light cabin faces even when they have no tags. Run ./test.sh and commit immediately once green. Keep scope tight and do not spend time re-planning.

### Send-back 2
At frame 1710 the near windows cover the seat backs, the left ceiling light disappears, and 5 m wall panels hide half the windows. Fix painter order: mark ALL cabin faces explicitly. Within the cabin draw the room envelope first (walls, ceiling, floor and end caps), then night panes and both strip lights, then seats and door. Use sortBias or equivalent, keeping exterior shell in front when outside. Split strips into ~1 m lengths if needed. Ensure BOTH strips and at least 3 windows per side visible at 28.5s. Add a render test for bright strip pixels in both top halves at 28.5s. In train.js both front cab panes and headlamp have -X normals, reverse to +X. Give raised cab an actual sloping windscreen, 0.4 m rake. No unrelated changes. Run suite, commit.
