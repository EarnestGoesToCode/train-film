Status: in progress (qwen-2)

# T-014: Match the selected bay and remove the last glass pop

## Goal
Polish round 2. At 17–22s the chosen window is a dark hole among bright gold panes. At about 25.36s the near plane removes the amber and fog layers before they have faded. Let the viewer discover the compartment gradually.

## Files this ticket may touch
- src/glass.js
- test/glass-transition.test.js

## Done when
- In drawBayGlass and shadeBay, fade ALL contributions including fog, frost, reflections and glow to zero smoothly by lens gap 0.18 m (before near clipping), beginning at ~0.85 m. No 18s hard switch. Add a warm translucent amber light layer across this aperture only, gradually starting as the coach emerges, matching the other windows at a distance (target mean red >150 at 19–21s) and dissolving as lens closes from gap 4.5 m to 1.6 m to reveal the existing world-space interior. No full-screen fades, cut or geometry switch. Preserve coat/cup contrast at 24s.
- The ice looks like smooth grey bars. Add fine broken, branching white-blue fernlike ice at two or more corners, anchored to pane UVs, fading with distance. Keep centres clear. Maintain soft breath condensation and make sure there is no measurable step at the bay near-plane cutoff. Reuse UV scratch storage rather than allocating one array per glass pixel. Keep performance <2s per shuttered output. 
- New small-render regression tests measure selected pane brightness and continuous reveal, exact lack of bay overlay by gap 0.18 (exclude opposite glass), and actual adjacent-frame mean RGB changes <5 on each pair from 25.25 through 25.6 s (include fractional cutoff). No edits to existing tests. Commit once green.
- Only the files listed above change. Include tests in the listed test files. Run the complete suite and report results.

## Test
```
./test.sh
node render.js --frame 1440
```

## Notes from the director
Read BRIEF.md. No dependencies, no Node in src, no Math.random. Seconds and fractional frames throughout. Use existing helpers. No question tool. Commit when green, then report concisely.
