Status: in progress (qwen-1)

# T-009: Make the empty carriage feel recently occupied

## Goal
Tell the ending through recognizable unattended objects. Everything is real world geometry inside cabinFaces and receives the existing coach sway exactly once. No people.

## Files this ticket may touch
- src/belongings.js
- src/cabin.js
- test/belongings.test.js

## Done when
- Add belongingsFaces(cx,t) before clipping/bias assignment in cabin.js, use layer 4 and appropriate relative bias so details stay on hosts. Keep existing tests and the entry opening clear. Use swayAt(t) from sway.js for all secondary movement. Avoid extra work when coach still in first tunnel.
- Two longitudinal brass rails near y=35.48,z=±0.58, with mounts and at least 5 visible hanging hand straps on each, local x=1.6,3.1,4.6,6.1,7.6. Give each leather hangers and an open hand-sized loop or triangular handle catching gold highlights. Length ~0.55 m. All swing around X in phase (~8 times sway roll). Pose a deep burgundy wool coat with sleeves, lapels, folds, buttons, contrasting scarf and brass hook on the far wall near local x=1.05,z=1.38, y=35.2 down to 33.85, swinging 0.2s behind straps. Visible as camera turns.
- Place a little wooden table just under far centre window (x≈0,z=1.12, top y=33.82), single tapered ivory paper cup with rolled rim, coloured band and half-full dark liquid whose plane tilts against roll. Readable as camera enters. On an empty seat place a folded-open cream newspaper with masthead, ink lines, columns, a picture block and a page whose outer edge lifts ~0.09 m then settles on a draught. Put it in view, e.g. over the near seat by draping it over a headrest on the right with the printed page hanging toward lens (avoid covering centre of -Z seat test). Small irregular dark wet patch with a glint on floor by end door.
- Tests verify time-varying poses (shared strap phase, lagged coat, fluid tilt, page movement), finite faces, projected visibility of props and changing yet smooth consecutive renders near 26s. Preserve 720p render budget. Keep changes focused, commit once green.
- Only the files listed above change. Include tests in the listed test files. Run the complete suite and report results.

## Test
```
./test.sh
node render.js --frame 1580
```

## Notes from the director
Read BRIEF.md. No dependencies, no Node in src, no Math.random. Seconds and fractional frames throughout. Use existing helpers. No question tool. Commit when green, then report concisely.
