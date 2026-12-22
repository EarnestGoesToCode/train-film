Status: in progress (qwen-1)

# T-030: Wrap the rock and soft snowline around the left wall

## Goal
Opening frame x=0..340 (of 1280) still shows one flat zigzag stripe on the vertical return. Make this connected to the newly textured cliff, with a rolling irregular crest and no harsh boundary.

## Files this ticket may touch
- src/valley.js
- test/return-light.test.js

## Done when
- Read ONLY sed -n '314,362p;421,441p' src/valley.js then implement in cliffReturn. Instead of two flat colour bands use a common smooth surface on both RETURN_ROCK and SNOW sections. With 4–6m horizontal spacing, round off steep changes in topAt (smooth multi-scale value noise at 18m and 45m scales). Remove the dark triangular teeth of addReturnSpurs, blend their relief into a naturally broken crest. Preserve the cliff corner connection, foot, talus, firs and existing tests.
- Give both quads face.normals (each point [0,0,-1]) and the SAME continuous face.surface(rgb,pos,normal,depth,cam) output, colour computed from world x,y regardless of which quad. Blend shadowed slate ~[17,24,43] into cold snow ~[69,87,119] across a 10-16m feathered band around 70% of the local summit. Modulate with soft vertical rock gullies, varied tongues of snow and a moonlit lip, vnoise anchored at 3 scales. No repeated stripes, no new depthTest, fade detail with distance. Keep valley geometry within existing budgets.
- test/return-light.test.js checks integrated surfaces, finite unit normals, colour continuity across the old dividing edge and meaningful variation within each region, stable for 3 adjacent camera positions. Aim under 1 second at frame 0.
 
## Test
```
node --test test/return-light.test.js test/slate.test.js test/cliff.test.js test/valley.test.js
```

## Notes from the director
vnoise, smoothstep, mix and clamp already imported. valleyFaces() returns the face list. Do not read whole files or run baseline. Make the edit immediately after the specified read and commit when targeted tests pass.
