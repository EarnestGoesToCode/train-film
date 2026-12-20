#!/usr/bin/env node
// Renders a contact sheet of the whole film: frames spread evenly across the
// 30 seconds, shrunk and laid out in one grid PNG so the film can be read in a
// single image. Node only; lives in tools/, so it may use Node built-ins.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createBuffer } from '../src/buffer.js';
import { encodePNG } from '../src/png.js';
import { renderFrame, WIDTH, HEIGHT, FRAMES } from '../src/scene.js';

// A new buffer of floor(width/factor) by floor(height/factor), where every
// output pixel is the mean of its factor x factor block of input pixels, per
// channel (alpha included), rounded with Math.round. Throws a RangeError when
// factor is not an integer of 1 or more.
export function downscale(buf, factor) {
  if (!Number.isInteger(factor) || factor < 1) {
    throw new RangeError(`factor must be an integer >= 1, got ${factor}`);
  }
  const outW = Math.floor(buf.width / factor);
  const outH = Math.floor(buf.height / factor);
  const out = createBuffer(outW, outH);
  const src = buf.data;
  const dst = out.data;
  const count = factor * factor;
  for (let oy = 0; oy < outH; oy++) {
    for (let ox = 0; ox < outW; ox++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let by = 0; by < factor; by++) {
        const sy = oy * factor + by;
        for (let bx = 0; bx < factor; bx++) {
          const sx = ox * factor + bx;
          const si = (sy * buf.width + sx) * 4;
          r += src[si];
          g += src[si + 1];
          b += src[si + 2];
          a += src[si + 3];
        }
      }
      const di = (oy * outW + ox) * 4;
      dst[di] = Math.round(r / count);
      dst[di + 1] = Math.round(g / count);
      dst[di + 2] = Math.round(b / count);
      dst[di + 3] = Math.round(a / count);
    }
  }
  return out;
}

// Copies src into dst with its top-left corner at (x, y), clipped to dst:
// nothing is written outside it and nothing throws. Copies all four channels.
export function pasteInto(dst, src, x, y) {
  for (let sy = 0; sy < src.height; sy++) {
    const dy = y + sy;
    if (dy < 0 || dy >= dst.height) continue;
    for (let sx = 0; sx < src.width; sx++) {
      const dx = x + sx;
      if (dx < 0 || dx >= dst.width) continue;
      const si = (sy * src.width + sx) * 4;
      const di = (dy * dst.width + dx) * 4;
      dst.data[di] = src.data[si];
      dst.data[di + 1] = src.data[si + 1];
      dst.data[di + 2] = src.data[si + 2];
      dst.data[di + 3] = src.data[si + 3];
    }
  }
}

function parseArgs(argv) {
  const opts = { cols: 5, rows: 4, scale: 4, out: 'out/contact-sheet.png' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--cols' || arg === '--rows' || arg === '--scale') {
      if (next === undefined || next.startsWith('--')) {
        throw new Error(`missing value for ${arg}`);
      }
      opts[arg.slice(2)] = Number(next);
      i++;
    } else if (arg === '--out') {
      if (next === undefined || next.startsWith('--')) {
        throw new Error('missing value for --out');
      }
      opts.out = next;
      i++;
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return opts;
}

function main() {
  const { cols, rows, scale, out } = parseArgs(process.argv.slice(2));
  const tiles = cols * rows;
  const tileWidth = Math.floor(WIDTH / scale);
  const tileHeight = Math.floor(HEIGHT / scale);
  const sheet = createBuffer(cols * tileWidth, rows * tileHeight);

  const started = performance.now();
  for (let i = 0; i < tiles; i++) {
    const frame = Math.round((i * (FRAMES - 1)) / (tiles - 1));
    const buf = createBuffer(WIDTH, HEIGHT);
    renderFrame(buf, frame);
    const tile = downscale(buf, scale);
    pasteInto(sheet, tile, (i % cols) * tileWidth, Math.floor(i / cols) * tileHeight);
    console.log(`frame ${frame}`);
  }
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, encodePNG(sheet));
  console.log(`${out} written in ${(performance.now() - started).toFixed(1)} ms`);
}

// Running the file is what triggers the CLI; importing it renders nothing.
if (typeof process.argv[1] === 'string' && process.argv[1].endsWith('contact-sheet.js')) {
  main();
}
