# Night Train

*Film 02 · One continuous shot through a carriage window*

A train leaves a mountain tunnel and crosses a trestle in falling snow. The camera catches up, slips through a lit window and comes to rest in an empty carriage.

<a href="https://github.com/EarnestGoesToCode/train-film/releases/download/v2.0.0/Night-Train-V2.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/preview.png">
    <img src="docs/preview.gif" width="544" alt="A train emerges from a tunnel onto a snow-covered trestle bridge.">
  </picture>
</a>

**[Download Night Train (MP4)](https://github.com/EarnestGoesToCode/train-film/releases/download/v2.0.0/Night-Train-V2.mp4)** · 30 seconds · 1280 × 720 · 60 fps · [Release notes](https://github.com/EarnestGoesToCode/train-film/releases/tag/v2.0.0)

## Who built it?

This film tests whether a frontier AI model can direct a shot while local coding agents build it. **Astra in Codex** broke the brief into tasks, reviewed frames and asked for fixes, like [moving a brass rail behind a newspaper](tickets/T-034-newsprint.md).

The two **local workers** were coding agents sharing one **Qwen 4** model on our computer through Ollama. They wrote the JavaScript and tests. The renderer draws every frame from that code.

## Follow the shot

| Time | What to look for | Source |
| --- | --- | --- |
| 0–6 s | A glow builds in the tunnel mouth above a frozen river. | [Valley](src/valley.js) · [Tunnel](src/tunnel.js) |
| 6–13 s | The headlight crosses the bridge while trusses pass close to the lens. | [Train](src/train.js) · [Bridge](src/bridge.js) |
| 13–22 s | The camera matches the train's speed. Near snow streaks past the windows. | [Camera](src/timeline.js) · [Snow](src/snow.js) |
| 22–30 s | The camera passes through the glass and the warm interior fills the frame. | [Glass](src/glass.js) · [Cabin](src/cabin.js) |

Each of the 1,800 frames is drawn from the camera and scene at that instant. Renderer V2 interpolates normals across curved surfaces and shades them per pixel. Look closely at the painted metal, rounded seats and fabric as the camera moves inside.

## Run it locally

From the repository root, use Node.js 22 or newer. The player and tests use only built-in modules. You can run both without installing npm packages or an AI model.

```sh
node tools/serve.js 8080
```

Open the [live player](http://127.0.0.1:8080/) to scrub through the scene. The browser draws frames on demand and may skip some to keep time. Use the MP4 for full-speed playback.

## Render the film

Run these in a second terminal. Install FFmpeg with the H.264 encoder `libx264` to join the frames into a movie.

```sh
./test.sh
node render.js --stills
node tools/contact-sheet.js
node render.js --all
node crew/stats.mjs --with-tests
```

The [dashboard](http://127.0.0.1:8080/dashboard.html) shows render progress, the contact sheet and the finished movie. The full render writes numbered PNGs and `out/film.mp4`. Save any previous export before rendering again.

## Compare the two versions

Use a full Git clone for this step. The comparison needs [the original revision](https://github.com/EarnestGoesToCode/train-film/commit/7f9cfeb48c77ddf3810a7d8a3f0dce9ee8a2f35a), which a source ZIP or shallow clone may omit.

```sh
node tools/benchmark-film.js
```

Open [Compare](http://127.0.0.1:8080/compare.html) and drag the divider across ten matching frames. [The brief](BRIEF.md) and [production tickets](tickets/) document the camera move and the rendering changes.

[Previous film · Lighthouse](https://github.com/EarnestGoesToCode/lighthouse-film) · [Renderer V2 template](https://github.com/EarnestGoesToCode/film-crew-template)
