# Brief: a night train, drawn in 2D, that looks 3D

## Goal
A 30-second, one-take shot at 1280x720, 60 fps (1800 frames), that looks like
a real 3D scene filmed by a drone, but is drawn with plain 2D drawing: no
WebGL, no 3D library. Depth comes from tricks the crew writes itself:
perspective projection, painter's order, parallax, atmospheric haze,
shading by light direction, soft shadows, fog and bloom.

One continuous camera move. No cuts anywhere, including the moment the
camera goes through the window. A cut would hide the hardest and best thing
in the film.

## The shot
Night, deep winter, snowing. A full moon high and slightly behind the
camera, so the snow has a rim of light on it and the frozen river below
holds a broken silver path.

A train comes out of a tunnel in a cliff face and crosses a trestle bridge
over the river. The camera is a drone: high and wide to begin with, then
dropping, closing, swinging round to run alongside the train, and finally
picking one lit window and going through it into an empty carriage.

### Beats, in seconds
- **0–6 s — the valley.** High and wide. Snow, cliff, the trestle bridge,
  the frozen river beneath it, the moon. The tunnel mouth is a black hole
  in the cliff. A glow grows inside it and spills onto the snow at its lip.
  Nothing else moves but the snow.
- **6–13 s — out.** The train bursts from the tunnel, headlight raking the
  snow, and runs onto the bridge. The drone drops and swings to the side,
  so the bridge trusses cut across the frame in fast near-field parallax
  against the slow valley behind.
- **13–22 s — alongside.** The drone matches the train's speed and closes
  on it. Snow streaks past the lens, big and fast and out of focus near,
  small and slow far. The carriage windows beat past: warm amber
  rectangles, the only warm thing in a blue film.
- **22–30 s — through.** The drone picks one window, closes, and passes
  through the glass. The exposure ramps from cold blue to warm amber as it
  goes. Inside: an empty carriage, and it holds there. The last two
  seconds, the carriage enters the next tunnel: the windows go black, the
  interior lights are suddenly the only light, and the film ends on the
  empty seats.

Seconds, never frames. The rate is set in one place and the beats must
survive a change to it.

## Empty, but lively
"Empty but lively" is the point of the ending, and it is the easiest thing
to get wrong. Lively means evidence of life, with nobody there. Everything
in the carriage moves, and everything moves together, because the carriage
is swaying on its bogies:

- hand straps hanging from the rail, all swinging in phase with the sway;
- a coat left on a hook, swinging a beat behind the straps;
- a half-full paper cup on a table, the liquid tilting with the sway;
- a newspaper open on a seat, one page lifting and settling on the heater
  draught;
- the overhead strip lights flickering, one tube dimmer and buzzing;
- breath-fog and a creep of frost on the inside of the glass;
- snow melted into a dark patch by the door;
- as the bridge trusses pass outside, moonlight strobes through the windows
  and sweeps across the empty seats.

The sway is one number — a slow roll and a faster vertical jiggle — and
everything in the carriage reads from it. That is what makes it feel like
one place instead of a set of separate animations.

## What makes it read as 3D
The crew must earn depth; nothing in the stack gives it for free.

- **The drone move.** One continuous camera path for the whole film. A
  moving camera is the single strongest depth cue, because everything
  parallaxes at its own rate.
- **The tunnel.** A dark-to-light reveal, and a headlight cone of lit air
  that fattens when it points towards the camera.
- **The snow.** Layers of flakes at several depths. Size, speed, blur and
  opacity all bound to distance. Snow is the cheapest honest depth cue in
  the film and the easiest to turn into noise — see the risks below.
- **The moon.** A specular path on the frozen river that breaks up on the
  ice, a rim of light on snow edges, and a cold fill on everything facing up.
- **The trusses.** Hard geometry close to the lens, moving fast against a
  slow background.
- **The window.** Going through it is a change of scale and of exposure,
  not a cut. The carriage interior lives in the same world coordinates as
  everything else, so the pass-through is only the camera moving.

## The two hard risks, named up front
1. **The pass-through.** The interior and the exterior have to exist in one
   world and one camera path, and the carriage shell must stop hiding the
   interior at the right moment without a visible pop. Build this early,
   not last, as a rough grey-box test. If it is going to be ugly, the crew
   should find out in the first third of the project.
2. **Snow that reads as depth, not noise.** Flakes must not shimmer or
   crawl between frames, must thin out with distance rather than stopping
   dead, and must never form a visible grid or repeat. Test it on a still
   and on three frames in a row.

## Smoothness
This is the thing the last film got wrong, so it is a requirement here and
not a polish round.

Thirty frames a second strobes on a drifting camera, and frame rate alone
does not fix it: an instantaneous sample carries no motion blur, so
anything fast flickers however often you sample it. So:

- **60 fps.** `FPS` and `FRAMES` live in `src/film.js` and nowhere else.
  Every timeline function works in seconds or in normalized progress, so
  the rate can change without moving the shot.
- **A shutter.** Each output frame is the average of two renders taken
  across a 180-degree shutter, so `renderFrame` must accept a fractional
  frame number from the start. Nothing may assume an integer.
- **No crawling detail.** Per-pixel detail fades with distance, and no pass
  may shimmer between consecutive frames. Test any new pass on three frames
  in a row, not one.

The last film also read as slow in its first third, which is a different
fault: nothing entered, left or changed scale for ten seconds. Every beat
above has to earn its time.

## How it is built (zero installs)
- Plain JavaScript (ES modules) that runs in Node and in a browser.
- The renderer draws into its own RGBA pixel buffer. Node writes frames as
  PNG with the built-in zlib, so no npm packages are needed.
- `node render.js --frame 450` writes one still to out/frame-0450.png.
- `node render.js --all` writes every frame and, if ffmpeg is present,
  joins them into out/film.mp4 while keeping out/progress.json current.
- `index.html` plays the same scene live in a browser through a canvas.
- `node tools/contact-sheet.js` renders twenty frames across the film into
  one grid image. This is how the whole film gets judged.
- `node tools/serve.js` serves the player and dashboard.html.

## What is already here
This project starts from the engine of a finished film, so the crew spends
its time on this film and not on a PNG encoder. Already working and tested:
the pixel buffer, the PNG writer, vector and colour helpers, the camera and
perspective projection, mesh helpers, polygon fill with a per-pixel face-id
map, depth-sorted face drawing, haze, light-direction shading, bloom,
vignette and layer compositing; and the whole crew harness — dispatch,
worktrees, stats, dashboard, contact sheet, the server.

**The suite is red on a fresh clone: seven tests fail because `src/scene.js`
does not exist yet.** That is T-001's job and nothing else is wrong.

Not carried over, because they belong to the other film: the sea, the sky's
dusk gradient, the lighthouse models, the beam, the surf, the rock texture,
the clouds, the scene wiring and the timeline. The reference repo is
`../lighthouse-film`. Proven things worth reading there rather than
reinventing: smooth value noise (`vnoise` in src/surf.js), per-pixel
relighting through the face-id map (src/groundfx.js), a volumetric light
shaft hidden behind scene depth (src/beam.js with `sceneDepth`), and
parallax wave bands with a distance fade (src/sea.js).

## Suggested ticket order
The director decides; this is a starting shape.

1. Scene skeleton: `src/scene.js`, `env.js`, `timeline.js` and a camera
   path, rendering a flat night sky. Gets the suite green. (T-001 is written.)
2. Value noise and the snowfield: layered flakes with distance-bound size,
   speed and opacity.
3. Terrain: the valley, the cliff and the frozen river as depth-sorted
   geometry, with moonlight and haze.
4. The trestle bridge: trusses, deck, and the near-field parallax they give.
5. The train: locomotive and carriages as simple shapes, on a path along
   the track, with lit windows.
6. The tunnel mouth, the headlight cone, and the glow before the train
   appears.
7. The moon: specular path on the ice, rim light on snow.
8. The grey-box pass-through: camera path through the window, exposure
   ramp, carriage shell hiding and revealing the interior.
9. The carriage interior: the set, the sway, and everything that reads
   from it.
10. The timeline over 30 s, and index.html.
11. Polish rounds, chosen by the director from contact sheets.

## How the director checks work
- Tests: `./test.sh` must pass.
- Looks: after each visual ticket, the director looks at one still, the frame
  that shows the change best. Flat or wrong is a send-back, with numbers.
- Speed: a frame under 2 seconds including both shutter samples, so the
  whole film renders in well under half an hour.

## Budget
The director keeps its messages short and reviews stills and contact sheets,
not every line of code.
