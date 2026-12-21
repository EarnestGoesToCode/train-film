Status: in progress (qwen-1)

# T-017: Make the finished film playable in the dashboard

## Goal
The rendered MP4 is valid, but the in-app browser reports Unable to play media. Offer a local VP9 WebM fallback and support seeking while keeping the existing H.264 export and live canvas.

## Files this ticket may touch
- tools/serve.js
- dashboard.html
- render.js
- test/browser-video.test.js

## Done when
- In the local loopback server serve .webm as video/webm. For .mp4 and .webm return correct Content-Length, Accept-Ranges: bytes, support single HTTP byte ranges (including open-ended and suffix) as 206 with Content-Range, invalid unsatisfiable ranges 416, HEAD without payload, ordinary GET 200. Preserve existing safety guard and simple tests with missing req.headers/method. Prefer streaming bigger files.
- Dashboard uses one persistent video element with controls, playsinline, locally detected sources, typed MP4 (avc1.640020) and WebM (vp9) options. Include direct links to present video files. Browser must fall through to WebM when MP4 unsupported; do not recreate player every poll. Keep stats and contact sheet. Existing MP4 is 1280x720 60 fps high profile level 3.2. No external assets.
- After successful MP4 join with +faststart, if ffmpeg has libvpx-vp9, generate an optional out/film.webm from the same PNGs using FPS and FRAMES, -row-mt 1 -threads 6 -tile-columns 2 -deadline good -cpu-used 4 -crf 25 -b:v 0 -pix_fmt yuv420p. If optional encoder unavailable or fails, preserve valid MP4 and report warning. Do not leave stale fallback after future re-render. Do not run full render yourself, director already encoded both in main.
- Tests using request doubles or pure helpers, no actual server needed. Test MIME, ranges, fallback sources, video export options. Run suite and commit promptly.
- Only the files listed above change. Include tests in the listed test files. Run the complete suite and report results.

## Test
```
./test.sh
```

## Notes from the director
Read BRIEF.md. No dependencies, no Node in src, no Math.random. Seconds and fractional frames throughout. Use existing helpers. No question tool. Commit when green, then report concisely.
