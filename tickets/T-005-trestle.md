Status: in progress (qwen-1)

# T-005: Snow-capped steel trestle and close truss parallax

## Goal
Carry the railway from x=0 to 408 over the ice. Make the long dark span and tall braced bents striking at 0s and let the drone look through real moving diagonals from 6 to 14s. Leave the close window approach clear.

## Files this ticket may touch
- src/bridge.js
- src/scene.js
- test/bridge.test.js

## Done when
- Cache meshes in bridge.js. Steel deck top y=31.65, rails at z=±0.75 with top y=32. Centre z=0. Split longitudinal parts into <=6 m spans. Snow shoulders, twin rail highlights, wood sleepers at ~0.9 m spacing fading with distance. Lattice girder under deck, repeated pairs of inward tapering piers every 24 m from y=0, wider masonry footings, cross-braces. Add restrained soft contact shadows at pier bases on ice. Dark navy steel with mid-blue light-facing sides and crisp thin moonlit snow on top edges. Clear contrast at 0s.
- Use real slanted beams, not only boxes. Through-truss uprights and diagonals from y=31.5 to y=38.4 at z=±2.6, 12 m bays, beam width ~0.21 m, rivet plates at joints. Run both sides from x=0..168, then only far side to x=408 to let camera in. For camera on -Z, paint far truss, piers, deck behind train and near truss separately AFTER train on the 2x layer. Keep train and cabin faces unchanged. Avoid painting near truss over the camera once passed. No geometry through carriage. Skip exterior work inside and respect models:false. 
- Tests verify geometry extent, unobstructed opening at coachX(22), near-truss occlusion/motion across three consecutive rendered frames near 11s with mean RGB deltas <15 and nonidentical bytes. Cache static work and keep full frame <1s.
- Only the files listed above change. Include tests in the listed test files. Run the complete suite and report results.

## Test
```
./test.sh
node render.js --frame 630
```

## Notes from the director
Read BRIEF.md. No dependencies, no Node in src, no Math.random. Seconds and fractional frames throughout. Use existing helpers. No question tool. Commit when green, then report concisely.
