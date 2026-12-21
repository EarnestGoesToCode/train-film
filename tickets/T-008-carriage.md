Status: in progress (qwen-2)

# T-008: Furnished night carriage, sway and travelling light

## Goal
Replace the bare greybox with an inviting, richly detailed vintage sleeper-train saloon. Frame 1740 should read immediately as a warmly lit empty carriage, with dimensional seats, a dark aisle, framed windows and amber lights. Loose belongings and frost are next ticket.

## Files this ticket may touch
- src/cabin.js
- src/sway.js
- src/scene.js
- test/carriage.test.js

## Done when
- Keep the one continuous world and entry clear. Export swayAt(t) in sway.js returning {roll, lift}, roll ~0.018 radians at 0.57 Hz plus small secondary oscillation, lift ~0.012 m at 2.3 Hz. Apply the same gentle roll around x through [coachX,34.4,0] and lift to the selected coach shell and contents together. Keep camera path and tests. Ensure cabin layer ordering remains consistent across the crossing by using the same relative biases outside as inside, behind the shell outside. Do not draw interior over outer walls.
- Upholster visible seats with deep petrol teal cushions, rounded or bevelled headrests, ivory antimacassars, fine warm piping, dark plinths and wooden armrests. Keep row centres ±2.5,5,7.5 m, seat tops y=33.48, aisle half-width ~0.55. Add soft grounding shadows under seats. Rich dark floor with long narrow aisle runner and two thin gold border lines. Warm wood lower wall, cream upper panels, dark inset surrounds and brass sill trim on all windows. Curved ceiling edges, luggage racks, contrasting end door inset panel, small dark door window, handle, trim and amber lamp above. Draw all details as real projected geometry. Layer offsets should keep decorative parts on their hosts, no floating/leaks. No people.
- Two segmented ceiling strips with metal channels and regularly spaced mounts, one tube visibly dimmer with low-amplitude rapid buzz flicker (visual) and gentle irregular overall flicker. Vary the light across the cabin: softly pooled amber over each row and corners in shadow. Strobe cold blue bands across seat and wall surfaces from truss gaps tied to coachX(t) modulo 12 m, smooth transitions, stop at 28s as outside light disappears. Make windows near black by 28.7s (avoid exposure lifting black in scene.js), with clear cold blue before. Keep real glass opening intact. 
- Tests for sway bounds, coach and furniture moving together, variation in flicker, moonlight sweep and blackout, visible seat/aisle contrast at 29s, 3 consecutive frames near 27.8s with smooth changes. Avoid excessive faces and per-frame overhead. Commit immediately when green.
- Only the files listed above change. Include tests in the listed test files. Run the complete suite and report results.

## Test
```
./test.sh
node render.js --frame 1740
```

## Notes from the director
Read BRIEF.md. No dependencies, no Node in src, no Math.random. Seconds and fractional frames throughout. Use existing helpers. No question tool. Commit when green, then report concisely.

### Send-back 1
Frame 1740 is dominated by two featureless flat olive seat backs, about 160x170 px each at 640. Detail the visible -X back face of each seat. Add an inset upholstered panel in desaturated deep turquoise with 0.02 m piping, a stitched dark lower magazine pocket, 3–5 narrow seams and a thin brass grab bar across the top with two end mounts. Add a darker outer frame and lighter inner panel with >=18 levels luminance difference. Ensure the upholstery reads blue-green in rendered pixels (blue > red, green > red by ~25). Preserve the existing test sample on the seat. Make the aisle edges visible by fixing the seat shadow rectangles that cover the gold lines. Test adjacent frames as before and commit. Limit to cabin detail, no redesign.
