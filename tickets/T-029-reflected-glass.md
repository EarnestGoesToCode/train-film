Status: in progress (qwen-2)

# T-029: Light behind glass in the ordinary coach windows

## Goal
At 17–23s ordinary bays are identical flat orange rectangles with hard square silhouettes. Give ordinary bays the depth of the selected window without disturbing the passage through it.

## Files this ticket may touch
- src/train.js
- src/glass.js
- src/pane-light.js
- test/pane-light.test.js

## Done when
- In train.js bayFaces tag the ordinary bay fill and internal bands, shade, divider and silhouettes BEFORE the frame group, with a shared per-bay object identifying seed and the base quad. Do not tag open bay or frames. Use a shallow rounded top on the two little seat silhouettes in place of square blocks. Preserve bayDressing, all warmth and gap probes.
- In glass.js reuse drawPaneGlass bounding box, quadUV and ids for visible ordinary panes on the exterior only. Mask to tagged faces, respect occlusion. No pass on the selected opening. Shade visible pixels with a cheap reusable function in src/pane-light.js. Create a soft amber pool with a brighter core, dark falloff near gasket (15–25%), faint pleated curtain at alternating sides and a broad cool reflected silhouette of snowy ridges with a diagonal sky glint over the top third. Reflections shift smoothly with camera angle and stay consistent across adjacent bays. Keep centre warm, edge reflections visibly cool. Fade out the fine detail at distance. No random or screen-locked noise. Keep 1320 and 1500 under 2s.
- test/pane-light.test.js checks colour falloff, glint moves with view angle, deterministic and stable over 3 adjacent small renders around 22s, ordinary bays tagged and selected bay stays clear. Do not change existing tests.
 
## Test
```
node --test test/pane-light.test.js test/train-finish.test.js test/glass*.test.js test/crossing.test.js
```

## Notes from the director
Only read sed -n '311,344p' src/train.js and sed -n '233,300p;466,474p' src/glass.js. Implement the material first then wire in. Faces are copied with spread into sceneFaces, so use transformed face.pts of tagged base quad for projection. No exploration or baseline. Commit promptly after ticket test.

### Send-back 1
Your shadePaneLight and roundedTopZ are committed, no wiring or test yet. No analysis or other file reads. Use sed -n '328,355p' src/train.js then immediately edit bayFaces: use roundedTopZ in place of quadZ for silhouettes. Before end of !open, give the seven faces one shared bayTag object with seed, mark faces[0].bayBase=true. All spreads preserve these by reference. In src/glass.js drawPaneGlass (233–300), also accept face.bayBase when camera outside. Use face.pts for quadFrame, and for bays require faces[ids[row+xx]-1]?.bayTag === face.bayTag instead of the single id. On bay pixels call imported shadePaneLight(d,i4,1-uv[0],uv[1],constants) with amt 1, ang Math.atan2(cam.forward[0],cam.forward[2]), side ±1 by seed and detail fading 8–50m. Preserve old shadePane for night. For test use shader probes plus trainFaces at 22 ±1/60 to check tagged and open bays, no need to render. Do not read renderer, scene or existing tests. Only run ticket command, fix actual failures, commit immediately.
