// The live player: plays the film on the canvas in a browser, in real
// time. Browser only; no Node imports. The two pure timing helpers at the
// top are exported so the test suite can check them without a DOM; the
// browser wiring below runs only where a document exists.
import { WIDTH, HEIGHT, renderFrame } from './scene.js';
import { FPS, FRAMES, DURATION } from './film.js';
import { createBuffer } from './buffer.js';

// The frame at a moment of film time, in seconds. The hair of tolerance
// keeps a seek exact: n / FPS * FPS is not always n in floating point (at
// 60 fps, frame 123 lands on 122.99999999999999), so a seek would
// otherwise show the frame before the one asked for. The tolerance is
// 1e-6 s, a hundredth of a microsecond of film: invisible, and far more
// than the representation error. The result is clamped into the film.
export function frameAt(elapsedSeconds) {
  const frame = Math.floor(elapsedSeconds * FPS + 1e-6);
  return Math.max(0, Math.min(FRAMES - 1, frame));
}

// The top of the scrub range: the last frame of the film.
export function scrubMax() {
  return FRAMES - 1;
}

function startPlayer() {
  const canvas = document.getElementById('film');
  const ctx = canvas.getContext('2d');
  const playButton = document.getElementById('play');
  const scrub = document.getElementById('scrub');
  const info = document.getElementById('info');

  const buf = createBuffer(WIDTH, HEIGHT);

  // The scrub range comes from the film, not from the markup.
  scrub.min = '0';
  scrub.max = String(scrubMax());

  let playing = true;
  let elapsed = 0; // seconds of film time so far
  let lastTick = null; // timestamp of the previous animation frame
  let lastFrame = -1; // the frame last drawn; -1 forces the first draw
  let lastRenderMs = 0;

  function drawFrame(frame) {
    const started = performance.now();
    renderFrame(buf, frame);
    lastRenderMs = performance.now() - started;
    lastFrame = frame;
    ctx.putImageData(new ImageData(buf.data, WIDTH, HEIGHT), 0, 0);
  }

  function tick(now) {
    if (lastTick === null) lastTick = now;
    // Add the real time since the previous tick, so the film keeps
    // real-time speed even when a single frame takes longer to render.
    if (playing) elapsed += (now - lastTick) / 1000;
    lastTick = now;
    if (elapsed >= DURATION) elapsed %= DURATION; // loop at DURATION

    const frame = frameAt(elapsed);
    if (frame !== lastFrame) drawFrame(frame); // skip when nothing changed

    scrub.value = String(frame);
    info.textContent =
      `frame ${frame} / ${FRAMES - 1}   ` +
      `${(frame / FPS).toFixed(2)} s   ` +
      `render ${lastRenderMs.toFixed(1)} ms`;
    requestAnimationFrame(tick);
  }

  playButton.addEventListener('click', () => {
    playing = !playing;
    playButton.textContent = playing ? 'Pause' : 'Play';
  });

  scrub.addEventListener('input', () => {
    // Seeking: jump the film clock to the dragged frame. frameAt reads it
    // back exactly, paused or not, the last frame included.
    elapsed = Number(scrub.value) / FPS;
  });

  requestAnimationFrame(tick);
}

// Wiring runs only in a browser; a Node import gets the pure helpers above.
if (typeof document !== 'undefined') startPlayer();