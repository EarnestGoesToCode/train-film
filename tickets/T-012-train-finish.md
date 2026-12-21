Status: in progress (qwen-2)

# T-012: Keep the amber windows visible and finish the train exterior

## Goal
Polish round 1. Frames 947, 1042, 1136, 1231, 1326 show huge blank rectangles and half-windows. Long coach walls paint over coplanar windows. The dark engine reads as a featureless plank for several seconds. Fix the entire moving exterior.

## Files this ticket may touch
- src/train.js
- src/scene.js
- test/train-finish.test.js

## Done when
- Preserve timeline, 9 bays per coach, clear swaying opening, interior and all train dimensions. Split -Z wall and trim by bay, give window/trim overlays a reliable small sort bias in front of their own backing. Prevent nearer train parts from being overwritten by long adjacent ones. Close selected coach ends from outside and couple cars with dark concertina connectors. Ensure same cold exterior lighting on selected coach as other coaches, not warm from cabin volume. Keep nearby truss occlusion.
- Elegant midnight blue enamel body (target visible midtones RGB ~30,53,80), fine paired cream/gold pinstripes below windows, snowy continuous bevel along roof shoulder, inset panel seams, dimensional undercarriage springs and circular flanged wheel profiles on bogies. Frame ALL coach windows including selected opening with stepped dark gasket, narrow brass inner bead, metal outer frame, icy blue top glint, projecting sill. Do not reduce the clear aperture. Other amber bays: add narrow vertical dividers, gradient-like lighting, inner shade at top and varied curtains or silhouettes of seat backs along lower edge. Keep warm rectangles distinct. Make repeated parts stable and anti-aliased. 
- Add side cab glazing, warm cab detail, repeated louvred engine vents, a cream lightning stripe, access panels, handrails and wheel detail to the 20m locomotive. Avoid solid flat black mass or open ends.
- Tests at 17.4, 19 and 20.5s project all in-frame near-side ordinary bay centres on selected coach, assert warm pixels around each visible centre in the rendered image, unlike before. Verify shape/visibility of target opening and 3 consecutive frames around 19s. No change to shutter, trajectories or interior. Budget <2s for complete frame including shutter. Commit as soon as green.
- Only the files listed above change. Include tests in the listed test files. Run the complete suite and report results.

## Test
```
./test.sh
node render.js --frame 1136
```

## Notes from the director
Read BRIEF.md. No dependencies, no Node in src, no Math.random. Seconds and fractional frames throughout. Use existing helpers. No question tool. Commit when green, then report concisely.

### Send-back 1
At 1042 a 2 m open air gap separates engine and coach: connectorFaces(cx+10,nx-20,35.2) is a floating roof. Run concertina from y=32.9 to y=35.2 with top closure no higher than engine roof and a coupler bar at y=32.6 bridging under it. At 1136 every bay repeats identical seats (seed is constant within coach); pass a stable distinct seed per k and coach, and increase bias for the missing narrow mullion and trim so they remain visible at oblique angles (e.g. 0.6 m more than amber). Add checks for gap closure and real per-bay variation. Keep existing amber visibility tests. Commit when green.
