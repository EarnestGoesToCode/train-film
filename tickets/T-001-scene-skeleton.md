Status: in progress (qwen-1)

# T-001: Scene skeleton, and the suite green again

## Goal
This project starts from a finished film's engine with that film's scene
removed, so seven tests fail: `src/scene.js` does not exist and four files
import it. Stand up the train film's own timing, scene, environment and
timeline — a night sky, a moon, and a camera path that moves for the whole
film — so the whole suite passes and `node render.js --frame N` writes a
picture. No terrain, no train, no snow yet: those are later tickets. This
is the spine everything else hangs on, so the names below matter.

## Files this ticket may touch
- src/film.js
- src/scene.js
- src/env.js
- src/timeline.js
- src/sky.js
- test/film.test.js
- test/scene.test.js
- test/env.test.js
- test/timeline.test.js
- test/sky.test.js

Read first (do not edit): BRIEF.md (the beats and their seconds, and the
Smoothness section, which this ticket has to make possible),
src/camera.js (`createCamera`, `project`, `horizonY`), src/buffer.js,
src/post.js (`bloom`, `vignette`, `clearLayer`, `compositeLayer`),
src/render3d.js (`drawFaces`, and its optional `ids` map), src/haze.js,
src/lighting.js (`makeShade`), render.js, src/player.js,
tools/contact-sheet.js and crew/stats.mjs (the four importers that are
broken now — see exactly what each one needs from scene.js).

## Spec (use these exact names; every later ticket depends on them)
No Node imports anywhere in src/: it must run in a browser too. No
`Math.random` anywhere — randomness must be a hash of position, so a frame
always renders the same bytes.

**src/film.js**, new, and importing nothing at all so anything may import
it without a cycle. This is the only place the rate and the length live:
```
export const FPS = 60;
export const FRAMES = 1800;
export const DURATION = FRAMES / FPS;   // 30
```

**src/scene.js**
- `export const WIDTH = 1280, HEIGHT = 720;` and
  `export { FPS, FRAMES } from './film.js';` — never a second copy of
  either number anywhere in the project.
- `renderLayers(buf, frame, opts = {})` draws one frame into `buf`.
  `opts` is `{ models = true, post = true }`, each switching off a group of
  passes so tests can compare paths. For now the passes are: the sky, then
  (when `models`) a 2x layer for geometry composited down — set the layer
  up exactly as a later ticket will need it, with a `Uint16Array` of face
  ids cleared each frame and kept between calls like the layer itself, even
  though there are no faces to draw yet — then (when `post`) bloom and
  vignette.
- `renderFrame(buf, frame)` draws everything, as `renderLayers` with no
  options.
- **`frame` may be fractional, everywhere.** The shutter ticket will render
  each output frame twice at sub-frame times and average the two, so
  nothing in the chain may assume an integer, round one, or use one as an
  array index without deriving it. This is the single most important
  constraint in this ticket: getting it wrong means redoing the timeline.
- Nothing allocated per frame that can be allocated once.

**src/timeline.js** — every function works in seconds or in normalized
progress, never in a hardcoded frame number.
- `timeAt(frame)` -> seconds, `frame / FPS`.
- `cameraAt(frame, width = 1280, height = 720)` -> a camera from
  `createCamera`, following the drone move of BRIEF.md. For this ticket it
  need only be a smooth path with no stops: start high and far
  (`pos` about `[-120, 180, -420]`, looking at about `[0, 40, 0]`) and end
  low and close (`pos` about `[18, 26, -36]`, looking at about `[26, 24, 6]`),
  eased so it never jerks. The later tickets will reshape it; what matters
  now is that it is one continuous function of `frame` with no cuts, that
  it accepts fractional frames, and that consecutive frames are always
  close together.
- `progressAt(frame)` -> 0 at frame 0 rising smoothly to 1 at
  `FRAMES - 1`, the film's one "how far through are we" number, for later
  passes to read. Derive it from `FRAMES`, never from a literal.

**src/sky.js**
- `MOON_DIR`, a normalized world vector for a high moon a little behind the
  camera's start: normalize `[-0.30, 0.86, -0.41]`.
- `skyColor(elevation)` -> `[r, g, b]` for an elevation 0 (horizon) to 1
  (straight up): a night gradient, roughly `[18, 26, 46]` at the horizon to
  `[4, 7, 16]` overhead. Use `gradient` from src/color.js.
- `moonGlow(gdot)` -> 0..~1.2 for `gdot` the cosine of the angle between a
  ray and `MOON_DIR`: a small bright disc plus a wide soft halo. A disc
  term of `Math.pow(gdot, 2200)` and a halo of `0.3 * Math.pow(gdot, 40)`.
- `stars(x, y, cam)` -> 0..1, a stable field from `hash2` in src/color.js,
  so stars never crawl between frames.
- `drawSky(buf, cam)` fills every pixel above `horizonY(cam)` with the
  gradient, the stars and the moon glow, in one pass over the rows, in the
  style of the fast pixel loops this engine already uses: no per-pixel
  allocation, plain numbers in the inner loop.

**src/env.js**
- `envAt(frame)` -> `{ progress, t, moonDir, sky, shade }`, the one
  per-frame settings object every later pass will read: `progress` from
  `progressAt`, `t` from `timeAt`, `moonDir` from `MOON_DIR`, `sky` an
  object for the sky pass, and `shade` the argument for `makeShade` in
  src/lighting.js, lit by the moon — a cold key `[150, 170, 210]` at
  strength 0.55, a dark blue sky fill, and haze. Build once at module load
  whatever does not change.

## Done when
- `./test.sh` passes with no failures, including the seven that fail now.
  Do not change those tests to make them pass: `test/browser-safe.test.js`
  and `test/stats.test.js` are correct and must go green because scene.js
  now exists.
- New `test/film.test.js`: `FPS` is 60, `FRAMES` is 1800, `DURATION` is
  exactly 30, and `FRAMES / FPS` is a whole number of seconds.
- New tests: `timeAt(FRAMES)` equals `DURATION`; `progressAt` is 0 at frame
  0, 1 at `FRAMES - 1`, and never decreases across 90 sampled frames;
  `MOON_DIR` is unit length; `skyColor(0)` is lighter than `skyColor(1)`;
  `moonGlow(1)` is far larger than `moonGlow(0.9)`; `stars` gives the same
  value for the same inputs twice.
- Fractional frames, tested explicitly, because the shutter depends on
  them: `cameraAt(100.5).pos` lies componentwise between `cameraAt(100).pos`
  and `cameraAt(101).pos`; `timeAt(100.5)` is strictly between
  `timeAt(100)` and `timeAt(101)`; `renderFrame` at frame 100.5 fills every
  pixel and does not throw; the camera's step between consecutive whole
  frames never exceeds 1.5 metres anywhere in the film.
- Scene: `renderFrame` fills every pixel (no alpha stays 0); the same frame
  twice gives the same bytes; frame 0 and frame 900 differ; a frame with
  `post: false` differs from the default; one 1280x720 frame renders in
  under 1 second — say the measured time in the report.
- `node render.js --frame 0` and `node render.js --stills` both write their
  PNGs, and `node tools/contact-sheet.js` writes out/contact-sheet.png.
  The director looks at the sheet: a night sky with a moon and stars, and a
  horizon that swings as the drone moves. It will be nearly empty. That is
  correct for this ticket.

## Test
```
./test.sh
node render.js --frame 0 && node render.js --stills && node tools/contact-sheet.js
```

## Notes from the director
- Tests use `node:test` and `node:assert/strict` only.
- Do not touch any file not listed above. Do not use the question tool: if
  something is unclear, make the simplest choice that fits the spec and say
  what you chose in your report.
- Commit as soon as the suite passes, then report.
