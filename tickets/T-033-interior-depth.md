Status: in progress (qwen-2)

# T-033: Warm reflected light, wood grain and shadows inside the carriage

## Goal
The 26s wall and coat and 29s ceiling look like flat cards. Sculpt them with light and shadow. Preserve timing and all faces.

## Files this ticket may touch
- src/cabin-light.js
- src/scene.js
- test/cabin-light.test.js

## Done when
- FIRST write src/cabin-light.js. Reusable relightCabinFace(face,cx,t) on cabin faces only. Call on the original unswayed face in src/scene.js sceneFaces immediately before swayFace, in the cabin loop only. Use surface(rgb,pos,normal,depth,cam) and unit face.normals for the following small set only. swayFace already undoes roll and lift for pos. Preserve pre-existing surfaces and normals, skipped faces and the public cabinFaces data. Do not modify any scene geometry.
- Layer 1 warm wall quads at |z|=1.6: rich softly wavy wood grain below y=34.92, a darker baseboard at y=33 and a soft shadow underneath the projecting sill at 33.9. At +Z give the coat (x=cx+1.05, y=33.85..35.14, half-width .32m) a soft cast shadow. Add depth to the burgundy cloth itself (layer 4 cloth faces on far side near local x=1.05 ±.44, y=33.85..35.14, z around 1.38 with swing; avoid glass and window trim), sculpt 4-6 soft folds in rich red, light upper shoulder, shadowed hem. Keep gold accents. 
- Layer 1 ceiling and 4-facet coves y>=35.5: blend the faceted lighting to a continuous gradient, glow along the two strips, darker corners. Soft pools along the aisle runner at y=33.015. All variations in carriage metres, fine details fade at distance. Keep warm light, strobe, sway and palette. No jitter, no added geometry. Limit cost: skip invisible treatment before 22s, fade in gently 22–24; if 1500 slows, smoothly engage only as lens enters. Keep both 1500 and 1740 below 2 seconds with two samples.
- test/cabin-light.test.js unit tests spatial falloff and attachment, exposure response and 3 adjacent reduced-size renders at 26s. No changes to prior tests.

## Test
```
node --test test/cabin-light.test.js test/carriage.test.js test/belongings.test.js test/crossing.test.js
```

## Notes from the director
Only read sed -n '152,171p' src/scene.js and sed -n '20,33p;230,260p;384,409p' src/cabin.js. Then write. Do not re-read other modules or run a baseline. Be efficient in per-pixel arithmetic. If a specific test fails, inspect only that error. Commit once the targeted tests pass.
