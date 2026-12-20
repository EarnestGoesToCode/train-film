// Post effects on a pixel buffer: compositing an oversize layer (which
// antialiases polygon edges), bloom for bright lights, and a vignette.
// No Node imports; browser-safe. No Math.random.

// --- layer compositing ---

// A "layer" is a normal buffer from createBuffer whose alpha means
// coverage: 0 = nothing drawn, 255 = drawn. clearLayer wipes every byte
// back to 0.
export function clearLayer(layer) {
  layer.data.fill(0);
}

// Composite `layer`, drawn at `factor` times the size of `dst`, onto `dst`.
// For each dst pixel, look at its factor*factor layer pixels: n = how many
// have alpha above 0, avg = the average colour of those. If n is 0 the pixel
// is left alone; otherwise dst = dst + (avg - dst) * n / (factor * factor).
// The alpha channel is not touched (frames are opaque, alpha 255).
// Throws an Error when the sizes do not match.
export function compositeLayer(dst, layer, factor = 2) {
  const dw = dst.width;
  const dh = dst.height;
  if (layer.width !== dw * factor || layer.height !== dh * factor) {
    throw new Error(
      `compositeLayer: layer is ${layer.width}x${layer.height}, ` +
        `expected ${dw * factor}x${dh * factor} (${factor}x of ${dw}x${dh})`,
    );
  }
  const d = dst.data;
  const s = layer.data;
  const sw = layer.width;
  const invK = 1 / (factor * factor);

  for (let y = 0; y < dh; y++) {
    const srcRow = y * factor * sw * 4;
    const diRow = y * dw * 4;
    for (let x = 0; x < dw; x++) {
      let n = 0;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let li = srcRow + x * factor * 4;
      for (let ly = 0; ly < factor; ly++) {
        for (let lx = 0; lx < factor; lx++) {
          if (s[li + 3] > 0) {
            n++;
            sr += s[li];
            sg += s[li + 1];
            sb += s[li + 2];
          }
          li += 4;
        }
        li += (sw - factor) * 4; // jump to the next layer row
      }
      if (n === 0) continue;
      const di = diRow + x * 4;
      const t = n * invK;
      d[di] += (sr / n - d[di]) * t;
      d[di + 1] += (sg / n - d[di + 1]) * t;
      d[di + 2] += (sb / n - d[di + 2]) * t;
    }
  }
}

// --- bloom ---

// Module scratch, reused between calls when the sizes match.
let bloomA = null; // the quarter-size bright image, sw*sh*3 floats
let bloomB = null; // blur ping-pong partner, same size
let bloomPrefix = null; // running-sum prefix for the box blur
let bloomColX0 = null; // add-back column map, rebuilt per call
let bloomColTx = null;
let bloomColX1 = null;

// One horizontal box blur pass over the interleaved RGB small image,
// running-sum: cost does not depend on r. Clamped edges: the window is
// clipped to the image.
function blurRows(src, dst, w, h, r, prefix) {
  const lim = w - 1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 3;
    for (let c = 0; c < 3; c++) {
      prefix[0] = 0;
      for (let x = 0; x < w; x++) {
        prefix[x + 1] = prefix[x] + src[row + x * 3 + c];
      }
      for (let x = 0; x < w; x++) {
        let lo = x - r;
        if (lo < 0) lo = 0;
        let hi = x + r;
        if (hi > lim) hi = lim;
        dst[row + x * 3 + c] = (prefix[hi + 1] - prefix[lo]) / (hi - lo + 1);
      }
    }
  }
}

// The same over columns.
function blurCols(src, dst, w, h, r, prefix) {
  const lim = h - 1;
  for (let x = 0; x < w; x++) {
    for (let c = 0; c < 3; c++) {
      prefix[0] = 0;
      for (let y = 0; y < h; y++) {
        prefix[y + 1] = prefix[y] + src[(y * w + x) * 3 + c];
      }
      for (let y = 0; y < h; y++) {
        let lo = y - r;
        if (lo < 0) lo = 0;
        let hi = y + r;
        if (hi > lim) hi = lim;
        dst[(y * w + x) * 3 + c] = (prefix[hi + 1] - prefix[lo]) / (hi - lo + 1);
      }
    }
  }
}

// Bloom: bright pixels bleed softly.
// opts = { threshold = 200, radius = 24, amount = 0.6 }.
// 1. A quarter-size bright image: each cell is the average of a 4x4 block,
//    per channel max(0, value - threshold).
// 2. Three passes of a separable box blur (horizontal then vertical), of
//    radius round(radius / 4 / 2) cells; three box passes look like a
//    gaussian.
// 3. Add it back to buf, scaled by amount * 255 / (255 - threshold), read
//    with bilinear interpolation so no 4-pixel blocks show. Additive only:
//    no pixel gets darker. Alpha untouched. Does nothing when amount <= 0.
export function bloom(buf, opts = {}) {
  const { threshold = 200, radius = 24, amount = 0.6 } = opts;
  // amount <= 0: nothing to do. threshold >= 255 would divide by zero (and
  // the bright image would be empty anyway): treat as nothing to do.
  if (amount <= 0 || threshold >= 255) return;

  const w = buf.width;
  const h = buf.height;
  const sw = Math.ceil(w / 4);
  const sh = Math.ceil(h / 4);

  const need = sw * sh * 3;
  if (!bloomA || bloomA.length < need) {
    bloomA = new Float32Array(need);
    bloomB = new Float32Array(need);
  }
  const needPrefix = Math.max(sw, sh) + 1;
  if (!bloomPrefix || bloomPrefix.length < needPrefix) {
    bloomPrefix = new Float32Array(needPrefix);
  }
  if (!bloomColX0 || bloomColX0.length < w) {
    bloomColX0 = new Int32Array(w);
    bloomColTx = new Float32Array(w);
    bloomColX1 = new Int32Array(w);
  }

  const d = buf.data;
  const bright = bloomA;

  // 1. quarter-size bright image.
  for (let cy = 0; cy < sh; cy++) {
    const y0 = cy * 4;
    const y1 = y0 + 4 < h ? y0 + 4 : h;
    for (let cx = 0; cx < sw; cx++) {
      const x0 = cx * 4;
      const x1 = x0 + 4 < w ? x0 + 4 : w;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      for (let y = y0; y < y1; y++) {
        const row = y * w * 4;
        for (let x = x0; x < x1; x++) {
          const i = row + x * 4;
          sr += d[i];
          sg += d[i + 1];
          sb += d[i + 2];
        }
      }
      const count = (x1 - x0) * (y1 - y0);
      const ci = (cy * sw + cx) * 3;
      const vr = sr / count - threshold;
      const vg = sg / count - threshold;
      const vb = sb / count - threshold;
      bright[ci] = vr > 0 ? vr : 0;
      bright[ci + 1] = vg > 0 ? vg : 0;
      bright[ci + 2] = vb > 0 ? vb : 0;
    }
  }

  // 2. three separable box blur passes, ping-ponging between A and B.
  const r = Math.round(radius / 4 / 2);
  let src = bright;
  let dst = bloomB;
  if (r > 0) {
    for (let pass = 0; pass < 3; pass++) {
      blurRows(src, dst, sw, sh, r, bloomPrefix);
      let swap = src;
      src = dst;
      dst = swap;
      blurCols(src, dst, sw, sh, r, bloomPrefix);
      swap = src;
      src = dst;
      dst = swap;
    }
  }

  // 3. add back, bilinear, scaled. Additive only.
  const scale = (amount * 255) / (255 - threshold);
  const colX0 = bloomColX0;
  const colTx = bloomColTx;
  const colX1 = bloomColX1;
  const xLim = sw - 1;
  for (let x = 0; x < w; x++) {
    let fx = (x + 0.5) / 4 - 0.5;
    if (fx < 0) fx = 0;
    if (fx > xLim) fx = xLim;
    const x0 = Math.floor(fx);
    colX0[x] = x0;
    colTx[x] = fx - x0;
    colX1[x] = x0 + 1 < sw ? x0 + 1 : xLim;
  }
  const yLim = sh - 1;
  for (let y = 0; y < h; y++) {
    let fy = (y + 0.5) / 4 - 0.5;
    if (fy < 0) fy = 0;
    if (fy > yLim) fy = yLim;
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    const y1 = y0 + 1 < sh ? y0 + 1 : yLim;
    const rowA = y0 * sw * 3;
    const rowB = y1 * sw * 3;
    const diRow = y * w * 4;
    for (let x = 0; x < w; x++) {
      const x0 = colX0[x];
      const tx = colTx[x];
      const x1 = colX1[x];
      const i00 = rowA + x0 * 3;
      const i01 = rowA + x1 * 3;
      const i10 = rowB + x0 * 3;
      const i11 = rowB + x1 * 3;
      const wr = src[i00] + (src[i01] - src[i00]) * tx;
      const wg = src[i00 + 1] + (src[i01 + 1] - src[i00 + 1]) * tx;
      const wb = src[i00 + 2] + (src[i01 + 2] - src[i00 + 2]) * tx;
      const vr = src[i10] + (src[i11] - src[i10]) * tx;
      const vg = src[i10 + 1] + (src[i11 + 1] - src[i10 + 1]) * tx;
      const vb = src[i10 + 2] + (src[i11 + 2] - src[i10 + 2]) * tx;
      const di = diRow + x * 4;
      d[di] += (wr + (vr - wr) * ty) * scale;
      d[di + 1] += (wg + (vg - wg) * ty) * scale;
      d[di + 2] += (wb + (vb - wb) * ty) * scale;
    }
  }
}

// --- vignette ---

// Multiply each pixel's colour by 1 - amount * q * q, where q is the
// distance from the centre divided by the distance from the centre to a
// corner (0 at the centre, 1 in the corners). Alpha is untouched.
// Does nothing when amount <= 0.
export function vignette(buf, amount = 0.25) {
  if (amount <= 0) return;
  const w = buf.width;
  const h = buf.height;
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  // q*q is what the formula uses, so no square roots are needed.
  const k = amount / (cx * cx + cy * cy);
  const d = buf.data;
  for (let y = 0; y < h; y++) {
    const dy = y - cy;
    const dySq = dy * dy;
    const diRow = y * w * 4;
    for (let x = 0; x < w; x++) {
      const dx = x - cx;
      const f = 1 - k * (dx * dx + dySq);
      const di = diRow + x * 4;
      d[di] *= f;
      d[di + 1] *= f;
      d[di + 2] *= f;
    }
  }
}