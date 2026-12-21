Status: in progress (qwen-2)

# T-006: Arched tunnel, approaching glow and moving headlight

## Goal
Give the first six seconds a visible build, then rake the bridge with light as the engine emerges.

## Files this ticket may touch
- src/tunnel.js
- src/scene.js
- test/tunnel.test.js

## Done when
- Build a cached chunky stone tunnel entrance facing +X at x=0.2 around the track. Soot-black arched opening, y=31.5 up to 39.5, inner width 7 m, at least 16 radial masonry voussoirs with subtle variation, thick outer arch and snowy cap, flanking buttresses. Size surround ~14 m across. Draw before the train on the 2x layer, behind the bridge. Make legible against cliff at 0s. Skip unseen work. Respect models:false.
- In tunnel.js grow a restrained blue-white glow from zero at 0s to luminous at 6s inside the arch, with halo, snowy lip and widening pool on rails. Continue seamlessly from portal to locomotive lamp [noseX(t)+0.02,33.9,0] after 6s. Throw a 34 m cone of luminous air along +X tilted slightly down, brighter and wider when camera faces the lamp. Soft edges, dense near core, taper brightness, bright snowy shoulders, no hard triangle or opaque overlay. Project using real camera, bound cost to beam area. Composite appropriately on RGBA including empty layer pixels. Draw behind near trusses, not across train sides. Fade the tunnel spill after departure, avoid pop at 6s and fade distant or off-camera effects.
- Test portal extents, rising luminance at approach, beam orientation and falloff, fractional motion and nonidentical low-change rendered frames at 6s ±1 frame (mean RGB change <10). Keep existing suite green, report time for a 720p frame.
- Only the files listed above change. Include tests in the listed test files. Run the complete suite and report results.

## Test
```
./test.sh
node render.js --frame 420
```

## Notes from the director
Read BRIEF.md. No dependencies, no Node in src, no Math.random. Seconds and fractional frames throughout. Use existing helpers. No question tool. Commit when green, then report concisely.
