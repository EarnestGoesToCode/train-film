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
