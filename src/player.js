// The live player: plays the film on the canvas in a browser, in real
// time. Browser only; no Node imports.
import { WIDTH, HEIGHT, FPS, FRAMES, renderFrame } from './scene.js';
import { createBuffer } from './buffer.js';

const canvas = document.getElementById('film');
const ctx = canvas.getContext('2d');
const playButton = document.getElementById('play');
const scrub = document.getElementById('scrub');
const info = document.getElementById('info');

const buf = createBuffer(WIDTH, HEIGHT);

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

  const frame = Math.floor(elapsed * FPS) % FRAMES;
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
  // Seeking: jump the film clock to the dragged frame.
  elapsed = Number(scrub.value) / FPS;
});

requestAnimationFrame(tick);