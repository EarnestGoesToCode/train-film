Status: in progress (qwen-2)

# T-027: Sculpt the seating with fabric, soft shadows and warm light

## Goal
Make the big flat teal seat backs and brass handles look padded and lit in the closing shot. Work only on materials. No extra faces.

## Files this ticket may touch
- src/fabric.js
- src/rounded.js
- src/cabin.js
- test/fabric.test.js

## Done when
- FIRST write src/fabric.js. Pure reusable function of lit RGB (0–255), local y,z relative to panel centre, half extents, depth and material name. Use gentle top-light shading and soft contact shadows in the last .04 m around edges. On teal panels sculpt five pillowy vertical channels .14m wide with a bright shoulder, soft shadow at each seam and subtle deterministic textile grain (±3, fade with depth). Light to shade difference >=18 on the green channel. Add a dark soft shadow under the grab bar and above the pocket. Give the narrow brass tube a polished horizontal reflection gradient with a thin bright upper glint, rich gold centre, darker base. Slight soft folds on the ivory cover. No random noise, use cheap maths.
- Wire into the roundedFace surface in src/rounded.js, preserving its existing edge highlights. swayFace already passes unrolled coordinates. Tag the corresponding roundedFace calls in src/cabin.js with material names. Preserve palette, geometry, centre probes and lighting tests. No changes to renderer or tests outside this ticket.
- test/fabric.test.js exercises highlights, occlusion, channel contrast, determinism, depth fade and actual use in cabinFaces at t=29, 29+1/60, 29+2/60. Keep 1740 under 2 seconds.
 
## Test
```
node --test test/fabric.test.js test/rounded.test.js test/carriage.test.js test/belongings.test.js
```

## Notes from the director
Only read sed -n '36,83p' src/rounded.js and sed -n '470,575p' src/cabin.js. Write the shader immediately, then wire it. Do not read other files or run a baseline. Inspect only failures. Keep this compact and commit once the targeted test passes. Dispatcher runs the full suite.
