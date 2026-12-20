# Night train

A 30-second one-take shot, drawn in 2D with no WebGL and no 3D library, that
is meant to look like a real 3D scene filmed by a drone. BRIEF.md has the
shot. AGENTS.md has the rules the crew works by.

## Parts
- `src/` the renderer, plain ES modules that run in Node and the browser.
- `render.js` the CLI: `--frame N`, `--stills`, `--all`.
- `index.html` plays the same scene live through a canvas.
- `tools/` the server, the contact sheet, previews.
- `crew/` the dispatcher, the still helper and the stats collector.
- `tickets/` every piece of work, one file each.
- `dashboard.html` the film, render progress, crew metrics, contact sheet.
- `.crew/director.json` where the director records its own cost (see AGENTS.md).

## Running it with any director
The director is swappable: the contract is AGENTS.md, which most agent tools
read by default, and the workers are reached only through
`crew/dispatch.mjs`. Nothing in the harness knows or cares which model is in
the chair.

    ./setup.sh                        # once: git, the two worker worktrees
    node render.js --all              # 1800 frames and out/film.mp4
    node crew/stats.mjs --with-tests  # refresh the dashboard's numbers
    node tools/serve.js               # dashboard.html and the live player

Then open http://localhost:8080/dashboard.html and leave it open.

## State
Fresh clone: 93 tests pass, 7 fail. The seven all fail for one reason —
`src/scene.js` does not exist yet. `tickets/T-001-scene-skeleton.md` is
written and is the first job.

The engine came from a finished film in `../lighthouse-film`, which is worth
reading for techniques rather than reinventing them: smooth value noise,
per-pixel relighting through the face-id map, a volumetric light shaft
hidden behind scene depth, and parallax bands with a distance fade.
