Status: in progress (qwen-2)

# T-004: Moonlit winter valley and frozen river

## Goal
Give the wide shot a layered, illustrated alpine composition. Use an icy blue palette, broken silhouettes, luminous snowcaps and mist between ridges. Put the landscape behind the existing train. Bridge, portal masonry, headlight and falling snow follow separately.

## Files this ticket may touch
- src/valley.js
- src/noise.js
- src/sky.js
- src/scene.js
- test/valley.test.js

## Done when
- Add smooth deterministic value noise vnoise(x,z) in noise.js using hash2 and cubic interpolation. Cache static world geometry. Draw after sky and before all train/cabin faces as a SEPARATE drawFaces pass, never intermixed with cabin sort biases. Skip hidden work when inside. Preserve models/post options. No full-screen cut at window.
- Frozen river lies at y=0 below future bridge from x=0 to 408 along +X at y=32. Fill to horizon with cold blue ice, a broken silver reflection beneath visible moon, fine tapered leads and scattered snow drifts. Use perspective, world-locked smooth noise fading at distance. Keep the ice visible in lower centre at 0s. No large regular grid.
- Left cliff: craggy dark slate buttress x<=0 facing +X, summit y=75..100, recedes towards -X on camera side so sightline to [0,34,0] stays clear. Leave flat face at x=0 for upcoming tunnel portal (z=-6..6, y=29..42). Layered ledges with irregular bright snow lips. Snowy banks and grouped evergreen silhouettes of varied heights, at least 80 conifers. Keep approach corridor x>0, z<0 clear. Two or more receding layers of irregular jagged snow peaks at z=150..650, haze to blue, distinct light and shadow facets. Use directional moon shading, visible range from [9,16,30] in deep shade to [155,186,219] on snowy ridges. No black gaps or horizon seam.
- Keep MOON_DIR as the existing high light source. The opening camera cannot see this direction. Art direct a fixed visible lunar disc along normalized [0.05,0.22,1] (upper right in opening), radius ~18 px at 720p, crisp cool white core, soft blue halo extending ~100 px. Reflect its azimuth in the ice. Ensure mountains do not cover it at t=0. No second disc.
- Tests for deterministic continuous vnoise, visible moon, ice and terrain vs models:false, three neighbouring rendered frames at opening with low mean RGB change (<6) and nonidentical bytes, measured 1280x720 frame under 1s. Keep renderer fast.
- Only the files listed above change. Include tests in the listed test files. Run the complete suite and report results.

## Test
```
./test.sh
node render.js --frame 0
```

## Notes from the director
Read BRIEF.md. No dependencies, no Node in src, no Math.random. Seconds and fractional frames throughout. Use existing helpers. No question tool. Commit when green, then report concisely.

### Send-back 1
At frames 0 and 320 the cliff is a freestanding sheet ending at z=-55. Close that edge with a -Z facing return extending 350 m in -X and a snowy sloped summit. Break 3 straight shelves into 5-12 m ledges with varying thickness. Replace separate triangle peaks and flat half-height caps with continuous ridgelines across x=-900..850 sampled every ~12 m, each summit joined to neighbours, 3 noise frequencies for elevation, angular light/dark snow facets descending irregular distances down the slopes. Aim for readable snow values [100,130,170] on lit faces. Trees now go edge-on and some float: use crossed triangles facing -Z and +X, half-width ~0.2*height, 3 overlapping tiers, rooted on a continuous far snowbank at z=50..120. Ice reflection is a broad blurry puddle: narrow by 50% and modulate with finer elongated ripples in world z. Preserve moon. Fix models:false to omit geometry (including terrain), compare default vs disabled in test. Commit once tests pass.

### Send-back 2
At frame 0 the mountain snow is a checkerboard of 12 m wide vertical rectangles because ridgeFaces uses constant z and quantizes snowline to 4 levels. Replace only ridgeFaces and reduce bank brightness. Build each column with shared vertex positions for foot (y=0,z=L.z-65), snowline (y=h*snowFracAt(x),z=L.z-23+noise*12), crest (y=h,z=L.z). Offset intermediate x by up to 8 m. Join adjacent columns with triangles, dark under snowline and snow above, so actual diagonal edges and slope normals light them. Shared edges must meet without holes. Increase height variation (nearest h=40..115, middle 65..165), fade distant peaks into blue, keep moon clear at 0s. Scale BANK_SNOW by ~0.65 to remove cyan glare. No other changes. Run tests and commit.
