Status: in progress (qwen-1)

# T-034: Fix the newspaper and magazine pocket layering in the final shot

## Goal
The brass rail draws right across the newspaper at 29s and the pocket disappears behind the padded insert at 26s. Make the moving page read as folded newsprint under warm light.

## Files this ticket may touch
- src/belongings.js
- src/cabin.js
- src/newsprint.js
- test/rounded.test.js
- test/newsprint.test.js

## Done when
- In src/cabin.js seat set the rounded magazine pocket bias to 2.6 instead of 2 so it paints over the insert and its four seams at oblique angles. Keep stitch bias 3.
- In src/belongings.js paperFaces keep pageLift/geometry but raise hanging sheet sort order above the brass bar (bias 3.4 vs bar 3), print just in front (3.7), existing crease at 4. Give the sheet, ink and picture aligned normals and a surface callback using src/newsprint.js. Keep the page in front of the ivory cloth. Avoid any headrest showing through. Existing hanging page centre and test coordinates must stay unchanged. Preserve the <900 cabin face budget.
- In src/newsprint.js shade the fold with a broad paper curl highlight, mid-crease shadow and darker hem. Keep paper light cream. Transform the huge solid dark masthead rectangle into an original readable small block-letter DAILY masthead using procedural 5x7 letters on the paper, faint thin rules, a small shaded landscape column picture and finer broken ink lines. Local UVs follow the page lift. Avoid flashing at distance. No image files or libraries.
- In test/rounded.test.js line 93 switch only the rounded-face filter from presence of normals to the explicit f.rounded marker, since paper now also uses per-vertex normals. Do not relax any assertions. test/newsprint.test.js tests fold gradient, letters, moving sheet over handle and pocket in front of panel across 3 times at 29s. Preserve all existing tests.

## Test
```
node --test test/newsprint.test.js test/rounded.test.js test/belongings.test.js test/carriage.test.js
```

## Notes from the director
Only read sed -n '339,379p' src/belongings.js and sed -n '539,565p' src/cabin.js then implement immediately. face.surface(rgb,pos,normal,depth,cam) receives unswayed coordinates when normals array present, RGB 0–255. Paper normals point -X. No other exploration unless a test fails. Commit once targeted tests pass.

### Send-back 1
At 1740 the masthead is mirror-written YLIAD. Camera looks along +X and screen-right is decreasing world Z. Reverse just the masthead column index in src/newsprint.js around line 85 (column 0 must be at the largest z). Update your own test/newsprint.test.js probe coordinates to sample D A I L Y from largest z to smallest and explicitly test asymmetric glyph orientation, e.g. D left stem vs open right corner. Do not change anything else. Read only the two affected line ranges, run test and commit.
