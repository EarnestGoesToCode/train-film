Status: in progress (qwen-1)

# T-015: Keep the headlight luminous without washing out the bridge

## Goal
Polish round 2. The beam at 11–13s is a large solid white wedge. Keep the raking light and snow visible, with its brightness tied to the physical beam axis.

## Files this ticket may touch
- src/tunnel.js
- test/beam-falloff.test.js

## Done when
- The current facing term measures camera aim only. Make beamIntensity and drawHeadlampBeam share a corrected facing computation dominated by the dot of the +X beam direction with normalized lamp-to-camera, with a smaller camera gaze component so the existing look-at tests still hold. A side-on beam should be narrower and more transparent, a head-on one broader and brighter. Keep 34 m length. 
- Reduce washout: only a tiny core near lamp should approach white. Aim for bright mist near lamp fading to ~35% at halfway along cone, soft bell-shaped radial falloff, no harsh cropping at bounds. Keep foreground trusses dark by preserving draw order. At frame 757 the bright beam must not obscure far bridge geometry. Add soft concentrated blue-white flare ~0.6 m radius centred precisely at lamp, fade naturally when occluded by nose. Limit ground pool to deck shoulders |z|<=2.5 and feather it. No change to approach timing.
- Tests compare cameras equally aimed at lamp from front and side, axial/radial falloff, small fraction (<1%) of final pixels with all RGB >245 at 12.6s, controlled change over three successive rendered frames at 12.6s. Keep existing tests. Commit promptly.
- Only the files listed above change. Include tests in the listed test files. Run the complete suite and report results.

## Test
```
./test.sh
node render.js --frame 757
```

## Notes from the director
Read BRIEF.md. No dependencies, no Node in src, no Math.random. Seconds and fractional frames throughout. Use existing helpers. No question tool. Commit when green, then report concisely.
