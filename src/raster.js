// Scanline polygon fill. Screen pixels: x right, y down, origin top-left.
// No Node imports; browser-safe.

// Fill a polygon given in screen-pixel coordinates with the even-odd rule.
// pts: [[x, y], ...] (floats, 3 or more points). colour: [r, g, b].
// A pixel is filled when its centre (px + 0.5, py + 0.5) is inside.
// Watertight half-open rule: an edge crossing at x counts for centres with
// px + 0.5 >= x on the left end of a span and px + 0.5 < x on the right end;
// rows are treated the same way in y, so two polygons sharing an edge fill
// every pixel along it exactly once. No antialiasing.
// With alpha 1 the colour is written straight into buf.data; otherwise it is
// blended over the existing pixel. Points far off-screen are clipped to the
// buffer: no throwing, no looping over off-screen rows or columns.
// When `ids` is given (a Uint16Array of buf.width * buf.height), every pixel
// that is filled also gets ids[py * width + px] = id.
export function fillPolygon(buf, pts, colour, alpha = 1, ids = null, id = 0) {
  const n = pts.length;
  if (n < 3) return;

  // Clip the row range to the buffer up front.
  let yMin = pts[0][1];
  let yMax = pts[0][1];
  for (let i = 1; i < n; i++) {
    const y = pts[i][1];
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
  }
  const rowStart = Math.max(0, Math.ceil(yMin - 0.5));
  const rowEnd = Math.min(buf.height - 1, Math.ceil(yMax - 0.5) - 1);
  if (rowStart > rowEnd) return; // fully off-screen (or below)

  const d = buf.data;
  const width = buf.width;
  const r = colour[0];
  const g = colour[1];
  const b = colour[2];
  const blend = alpha < 1;
  const inv = blend ? 1 - alpha : 0;
  const useIds = ids !== null;

  const xs = new Float64Array(n);

  for (let py = rowStart; py <= rowEnd; py++) {
    const yc = py + 0.5;

    // Collect edge crossings for this scanline (half-open in y).
    let count = 0;
    for (let i = 0; i < n; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[(i + 1) % n];
      if (y0 === y1) continue; // horizontal edges never cross a scanline
      const covers =
        (y0 <= yc && y1 > yc) || (y1 <= yc && y0 > yc);
      if (!covers) continue;
      xs[count++] = x0 + ((yc - y0) * (x1 - x0)) / (y1 - y0);
    }
    if (count < 2) continue;

    // Sort crossings and fill the spans between pairs.
    const span = Array.prototype.slice.call(xs, 0, count);
    span.sort((a, b) => a - b);
    const pairs = count - (count % 2); // ignore a trailing degenerate crossing
    for (let s = 0; s < pairs; s += 2) {
      const xa = span[s];
      const xb = span[s + 1];
      if (xb <= xa) continue;
      // Pixel centres px + 0.5 in [xa, xb):
      let px0 = Math.ceil(xa - 0.5);
      let px1 = Math.ceil(xb - 0.5) - 1;
      if (px0 < 0) px0 = 0;
      if (px1 > width - 1) px1 = width - 1;
      for (let px = px0; px <= px1; px++) {
        const i = (py * width + px) * 4;
        if (blend) {
          d[i] = r * alpha + d[i] * inv;
          d[i + 1] = g * alpha + d[i + 1] * inv;
          d[i + 2] = b * alpha + d[i + 2] * inv;
        } else {
          d[i] = r;
          d[i + 1] = g;
          d[i + 2] = b;
        }
        d[i + 3] = 255;
        if (useIds) ids[py * width + px] = id;
      }
    }
  }
}