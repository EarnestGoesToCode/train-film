Status: in progress (qwen-1)

# T-007: Layered falling snow and a two-sample shutter

## Goal
Use stable world-space flakes to make the drone's speed and depth apparent without visual noise. Deliver shutter sampling on both Node and browser renders.

## Files this ticket may touch
- src/snow.js
- src/scene.js
- test/snow.test.js
- test/shutter.test.js

## Done when
- In scene.js keep renderLayers as a single instantaneous draw with fractional frames and options. renderFrame(buf,frame) must average two complete samples at frame-0.125 and frame+0.125 (midpoints of two equal bins over a 180-degree shutter). Reuse scratch buffer per size and round channel means. No integer snapping, preserve determinism even after seeking backwards. Clamp negative time at film start if necessary.
- Add drawSnow using deterministic hash-jittered world particles falling ~1.2 m/s, drifting laterally and projecting via the same camera. Several depths over ~0.6..95 m. Smooth fades at both limits, no grid or resets. Draw softly onto final buf before bloom when models enabled, allow snow:false for tests. Aim for ~400-900 visible flakes at 720p opening: subtle cold points far, ~1-2 px in middle, a handful of soft out-of-focus translucent 4-10 px streaks near. Smooth subpixel coverage. Project neighbouring instants for streak direction, scale with focal length. Avoid uniform confetti and hard white dots. No flakes drifting across nearer coach from behind it: use depth of the z=-1.6 plane at projected train pixels, taper to zero as lens reaches the glass and none inside. Preserve moon and tunnel readability.
- Tests: exact per-channel shutter math against two direct renders at fractional times, repeatability, flake size/opacity/distance and stable continuous particle motion, no cabin snow, actual visible contribution vs disabled, three consecutive renders around 15s with changing but bounded snow-only residual. Suite must pass. Report ms for final 1280x720 output frame with both samples (<1s target). Commit promptly once tests pass.
- Only the files listed above change. Include tests in the listed test files. Run the complete suite and report results.

## Test
```
./test.sh
node render.js --frame 900
```

## Notes from the director
Read BRIEF.md. No dependencies, no Node in src, no Math.random. Seconds and fractional frames throughout. Use existing helpers. No question tool. Commit when green, then report concisely.

### Send-back 1
Frames 90 and 900 show almost no snow at review scale. In 12 million m³, 14,600 particles yield <1 flake in the first 6 m. Add a separate much denser near/mid world field from hashed 3 m cells within 18 m of camera, smoothly fade in/out with depth. Aim for 40–90 visible flakes at 2..16 m including 3–10 within 6 m. Use radius ~1.4 px at 14 m up to ~5 px near and soft opacity ~0.25-0.48. Slightly enlarge distant specks (minimum sigma ~0.8 at 720p). Compute streaks with cameraAt((t+dt)*FPS,width,height) instead of the same cam, dt from FPS (remove hardcoded 1/60), smear up to 24 px with enough splats, smooth length transition. Occlude using ray intersection with z=-1.6 over entire train x range noseX-106..noseX, y=32..36.4, not flake's own x. Verify counts of near flakes at t=1.5 and 15 and genuine camera-driven directional movement. Keep tests and budget green, commit promptly.
