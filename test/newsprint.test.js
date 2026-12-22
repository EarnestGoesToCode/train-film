// Tests for the newsprint of the hanging page: the fold shading, the small
// block-letter DAILY masthead drawn per-pixel on the paper, the ink fading
// with distance, the moving sheet sorted over the brass handle, and the
// magazine pocket painted over the padded insert. Times are derived from the
// frame times near 29 s, never hardcoded frame numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sheetSurface } from '../src/newsprint.js';
import { belongingsFaces, pageLift, PAGE_LIFT } from '../src/belongings.js';
import { cabinFaces } from '../src/cabin.js';
import { coachX } from '../src/timeline.js';

// The three times the final shot is reviewed at, plus the time the pocket was
// seen behind the insert.
const TIMES = [29, 29 + 1 / 60, 29 + 2 / 60];

const PAPER_C = [232, 226, 208];
const INK_C = [44, 40, 38];
const PAPER_HEM = 34.16;
const PAPER_TOP = 34.64;

// The masthead band: one letter pixel is 6 mm, the word is 29 columns wide,
// centred across the page (z -1) with its top row at 34.618.
const PX = 0.006;
const MAST_TOP = 34.618;
const MAST_ZL = -1.087;
// Column 0 sits at the largest z: the camera looks along +X, so screen-right
// is decreasing z and DAILY must read from the largest z to the smallest.
const px = (col) => MAST_ZL + 29 * PX - (col + 0.5) * PX;
const py = (row) => MAST_TOP - (row + 0.5) * PX;

// The centre of a face.
const centre = (f) => {
  let x = 0, y = 0, z = 0;
  for (const p of f.pts) { x += p[0]; y += p[1]; z += p[2]; }
  const n = f.pts.length;
  return [x / n, y / n, z / n];
};

test('the sheet surface shades the fold: curl, crease and hem', () => {
  for (const t of TIMES) {
    const lift = pageLift(t);
    const s = sheetSurface(lift);
    const cx = coachX(t);
    const n = [-1, 0, 0];
    const depth = 1.98; // the page sits ~2 m from the lens: ink at full strength
    // The top of the page catches the broad curl highlight, off the crease.
    const curl = s(PAPER_C, [cx + 2.0, 34.63, -1.25], n, depth);
    assert.ok(curl.every(Number.isFinite) && curl.every((v) => v >= 0), 'shades cleanly');
    assert.ok(curl[0] > PAPER_C[0] + 1 && curl[1] > PAPER_C[1] + 1, 'the curl brightens the top');
    // The mid-crease shadow darkens the centre of the page.
    const crease = s(PAPER_C, [cx + 2.0, 34.4, -1.0], n, depth);
    assert.ok(crease[0] < PAPER_C[0] - 1, 'the crease darkens the middle');
    // The free hem sits in shadow, darker than the creased middle.
    const hem = s(PAPER_C, [cx + 2.0, PAPER_HEM + lift + 0.01, -1.0], n, depth);
    assert.ok(hem[0] < crease[0] && hem[2] < crease[2], 'the hem is the darkest band');
  }
});

test('the DAILY masthead is small block letters on the paper', () => {
  // One ink pixel per letter — D A I L Y — and paper gaps between the letters.
  const inkPixels = [[0, 0], [7, 0], [12, 0], [18, 6], [24, 0]];
  const gaps = [[4, 0], [5, 0], [11, 0], [17, 0], [23, 0]];
  for (const t of TIMES) {
    const s = sheetSurface(pageLift(t));
    const cx = coachX(t);
    const n = [-1, 0, 0];
    for (const [c, r] of inkPixels) {
      const rgb = s(PAPER_C, [cx + 2.0, py(r), px(c)], n, 1.98);
      assert.ok(rgb[0] < 60 && rgb[1] < 60 && rgb[2] < 60, `ink at ${c},${r}`);
    }
    for (const [c, r] of gaps) {
      const rgb = s(PAPER_C, [cx + 2.0, py(r), px(c)], n, 1.98);
      assert.ok(rgb[0] > 190, `paper at the gap ${c},${r}`);
    }
  }
  // The word stays a small block on the paper: its band sits inside the page,
  // well clear of the edges.
  assert.ok(MAST_ZL > -1.3 + 0.1 && MAST_ZL + 29 * PX < -0.7 - 0.1, 'the word fits the page');
  assert.ok(MAST_TOP < PAPER_TOP && MAST_TOP - 7 * PX > PAPER_HEM, 'the word sits high on the page');
});

test('the masthead reads DAILY left to right, not mirror-written', () => {
  for (const t of TIMES) {
    const s = sheetSurface(pageLift(t));
    const cx = coachX(t);
    const n = [-1, 0, 0];
    // The camera looks along +X, so screen-right is decreasing world z: the
    // word must read from the largest z (D) to the smallest (Y).
    assert.ok(px(0) > px(24), 'D sits at the larger z, Y at the smaller');
    // D is left-right asymmetric: its left stem is solid ink down the letter,
    // its top-right corner is open paper. Mirror-writing would put the stem at
    // the smaller z and ink the top-right corner, so these pin the orientation.
    const stemZ = px(0);
    const cornerZ = px(4);
    assert.ok(stemZ > cornerZ, 'the stem is at the larger z of the letter');
    const stem = s(PAPER_C, [cx + 2.0, py(3), stemZ], n, 1.98);
    const corner = s(PAPER_C, [cx + 2.0, py(0), cornerZ], n, 1.98);
    assert.ok(stem[0] < 60 && stem[1] < 60 && stem[2] < 60, 'the D stem is ink');
    assert.ok(corner[0] > 190, 'the D top-right corner is open paper');
  }
});

test('the solid masthead rectangle is gone', () => {
  for (const t of TIMES) {
    const cx = coachX(t);
    const ink = belongingsFaces(cx, t).filter((f) => f.colour.every((v, i) => v === INK_C[i]));
    // The two rules and the twenty column lines remain; the old solid
    // rectangle spanned 0.09 m of height, the rules and lines at most 0.015.
    assert.ok(ink.length >= 22, `the rules and columns remain: ${ink.length}`);
    for (const f of ink) {
      let lo = Infinity, hi = -Infinity;
      for (const p of f.pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
      assert.ok(hi - lo <= 0.02, `no solid masthead rectangle: ${hi - lo}`);
    }
  }
});

test('the ink fades with distance so the page does not flash', () => {
  for (const t of TIMES) {
    const s = sheetSurface(pageLift(t));
    const cx = coachX(t);
    const n = [-1, 0, 0];
    // A masthead ink pixel, read at three distances: dark up close, fading
    // smoothly, and plain paper far away.
    const near = s(PAPER_C, [cx + 2.0, py(0), px(0)], n, 1.98)[0];
    const mid = s(PAPER_C, [cx + 2.0, py(0), px(0)], n, 4.5)[0];
    const far = s(PAPER_C, [cx + 2.0, py(0), px(0)], n, 8)[0];
    assert.ok(near < 60, `the ink is dark up close: ${near}`);
    assert.ok(mid > near && mid < 200, `the ink fades with distance: ${mid}`);
    assert.ok(far > 200, `the paper reads plain far away: ${far}`);
  }
});

test('the moving sheet stays over the brass handle', () => {
  let prevHem = null;
  for (const t of TIMES) {
    const cx = coachX(t);
    const faces = cabinFaces(t);
    const sheet = faces.find((f) => f.layer === 4 && f.bias === 3.4 && f.surface);
    assert.ok(sheet, 'the hanging sheet is present');
    // The handle of the seat the page hangs over: the brass bar of the -Z
    // seat at the row, the one whose z matches the page.
    const bars = faces.filter((f) => f.material === 'brass' && Math.abs(centre(f)[2] + 1.0) < 0.3);
    const bar = bars.reduce((a, b) =>
      Math.abs(centre(b)[0] - (cx + 1.98)) < Math.abs(centre(a)[0] - (cx + 1.98)) ? b : a);
    // The sheet paints after the bar: a larger sort bias on the same layer.
    assert.ok(sheet.sortBias > bar.sortBias, 'the sheet clears the handle');
    // The hem rides the lift, and the sheet moves between the frames.
    let hem = Infinity;
    for (const p of sheet.pts) hem = Math.min(hem, p[1]);
    assert.ok(Math.abs(hem - (PAPER_HEM + pageLift(t))) < 1e-9, 'the hem follows the lift');
    assert.ok(hem >= PAPER_HEM && hem <= PAPER_HEM + PAGE_LIFT, 'the lift stays in range');
    if (prevHem !== null) assert.notEqual(hem, prevHem, 'the sheet moves between frames');
    prevHem = hem;
  }
});

test('the magazine pocket paints over the padded insert', () => {
  for (const t of [26, ...TIMES]) {
    const cx = coachX(t);
    const faces = cabinFaces(t);
    // The -Z seat the page hangs over: its back detail sits at cx + 2.5 -
    // 0.486, at z -1; the +Z seat of the row shares the plane, so the z
    // window keeps the two apart.
    const xb = cx + 2.014;
    const atRow = (pred) => faces.filter((f) => Math.abs(centre(f)[0] - xb) < 0.012
      && Math.abs(centre(f)[2] + 1.0) < 0.3 && pred(f));
    const pocket = atRow((f) => f.rounded && f.bias === 2.6)[0];
    const panel = atRow((f) => f.material === 'panel')[0];
    const seams = atRow((f) => !f.rounded && f.bias === 2 && f.material === undefined
      && centre(f)[1] > 33.5 && centre(f)[1] < 34.3);
    const stitch = atRow((f) => !f.rounded && f.bias === 3
      && Math.abs(centre(f)[1] - 33.8125) < 0.01)[0];
    assert.ok(pocket, 'the pocket is present');
    assert.ok(panel, 'the padded insert is present');
    assert.ok(pocket.sortBias > panel.sortBias, 'the pocket is over the insert');
    assert.ok(seams.length === 4, `the four seams remain: ${seams.length}`);
    for (const seam of seams) {
      assert.ok(pocket.sortBias > seam.sortBias, 'the pocket is over its seams');
    }
    // The stitch thread stays above the pocket at bias 3.
    assert.ok(stitch, 'the stitch is present');
    assert.equal(stitch.bias, 3, 'the stitch bias is unchanged');
    assert.ok(stitch.sortBias > pocket.sortBias, 'the stitch is over the pocket');
  }
});