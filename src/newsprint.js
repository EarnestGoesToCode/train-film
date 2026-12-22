// src/newsprint.js — the folded newsprint of the hanging page.
// All procedural: fold shading, a block-letter DAILY masthead, faint rules,
// fine broken ink lines and a small landscape picture, drawn per-pixel by
// surface callbacks. No image files, no libraries, no Math.random.
// Browser-safe: no Node imports.

import { clamp, mix, smoothstep } from './mathutil.js';

// The palette, shared with belongings.js.
const PAPER_C = [232, 226, 208]; // cream newsprint
const INK_C = [44, 40, 38]; // the ink

// The page geometry, in the same coordinates as belongings.js.
const PAPER_TOP = 34.64;
const PAPER_HEM = 34.16;
const PAPER_Z0 = -1.3;
const PAPER_Z1 = -0.7;

// --- the 5x7 block font ---
// Five letters, five columns and seven rows each, one column of space
// between them. Stored as seven row strings per letter, '1' ink, '0' paper.
const FONT = {
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
};
const MASTHEAD = 'DAILY';
const LETTER_W = 5;
const LETTER_H = 7;
const LETTER_GAP = 1;
// The whole word: 5 letters * 5 columns + 4 gaps = 29 columns.
const WORD_W = MASTHEAD.length * LETTER_W + (MASTHEAD.length - 1) * LETTER_GAP;

// The masthead sits near the top of the page, centred across its width.
// One letter pixel is PX metres; the word is PX * WORD_W wide and PX * 7 tall.
const PX = 0.006;
const MAST_TOP = PAPER_TOP - 0.022; // the top row of the letters
const MAST_ZC = (PAPER_Z0 + PAPER_Z1) / 2; // centred across the page
const MAST_ZL = MAST_ZC - (WORD_W * PX) / 2; // the left edge of the word

// The ink contrast fades with distance so a small or far page reads as plain
// cream instead of a noisy block of ink. Smooth, no hard thresholds.
const inkFade = (depth) => 1 - smoothstep(3.2, 6.5, depth);

// --- the sheet ---
// The surface callback of the hanging page: fold shading first (a broad curl
// highlight under the top edge, a shadow at the central crease, a darker hem),
// then the DAILY masthead and the faint rules and fine broken ink lines, all
// per-pixel on the paper. `lift` is captured so the hem shading and the local
// UVs follow the page as it moves.
export function sheetSurface(lift) {
  const hemY = PAPER_HEM + lift;
  const creaseZ = MAST_ZC; // the central crease runs down the middle
  return (rgb, pos, normal, depth) => {
    let [r, g, b] = rgb;
    const y = pos[1];
    const z = pos[2];

    // A broad curl highlight: the paper curls over the headrest, so the top
    // of the page catches more light.
    const curl = smoothstep(PAPER_TOP - 0.1, PAPER_TOP - 0.01, y);
    r += (252 - r) * curl * 0.16;
    g += (250 - g) * curl * 0.15;
    b += (244 - b) * curl * 0.13;

    // The mid-crease shadow: a soft dark band down the centre of the page.
    const crease = 1 - smoothstep(0, 0.05, Math.abs(z - creaseZ));
    r *= 1 - crease * 0.14;
    g *= 1 - crease * 0.13;
    b *= 1 - crease * 0.11;

    // The darker hem: the free edge sits in shadow.
    const hem = smoothstep(hemY + 0.07, hemY, y);
    r *= 1 - hem * 0.2;
    g *= 1 - hem * 0.18;
    b *= 1 - hem * 0.15;

    // The ink, faded by distance.
    const fade = inkFade(depth);
    if (fade > 0.004) {
      // The DAILY masthead: small block letters on the paper.
      if (y <= MAST_TOP && y >= MAST_TOP - LETTER_H * PX && z >= MAST_ZL && z <= MAST_ZL + WORD_W * PX) {
        // Column 0 sits at the largest z: the camera looks along +X, so
        // screen-right is decreasing z, and the word must read DAILY from the
        // largest z to the smallest.
        const col = Math.floor((MAST_ZL + WORD_W * PX - z) / PX);
        const row = Math.floor((MAST_TOP - y) / PX);
        if (col >= 0 && col < WORD_W && row >= 0 && row < LETTER_H) {
          const letter = Math.floor(col / (LETTER_W + LETTER_GAP));
          const within = col % (LETTER_W + LETTER_GAP);
          if (letter < MASTHEAD.length && within < LETTER_W) {
            const glyph = FONT[MASTHEAD[letter]][row];
            if (glyph[within] === '1') {
              r = mix(r, INK_C[0], fade);
              g = mix(g, INK_C[1], fade);
              b = mix(b, INK_C[2], fade);
            }
          }
        }
      }
      // Two faint thin rules: under the masthead and above the columns.
      const rule = (ry) => {
        const t = 1 - smoothstep(0, 0.0035, Math.abs(y - ry));
        if (t > 0) {
          r = mix(r, INK_C[0], t * 0.34 * fade);
          g = mix(g, INK_C[1], t * 0.34 * fade);
          b = mix(b, INK_C[2], t * 0.34 * fade);
        }
      };
      rule(MAST_TOP - LETTER_H * PX - 0.012);
      rule(34.283);
      // Fine broken ink lines: a faint horizontal grain across the columns,
      // broken up so the print does not read as a solid block.
      const grain = smoothstep(hemY + 0.03, hemY + 0.09, y) * (1 - smoothstep(34.3, 34.36, y));
      if (grain > 0) {
        const band = 0.5 + 0.5 * Math.sin(y * 540 + z * 90);
        const t = grain * band * 0.1 * fade;
        r = mix(r, INK_C[0], t);
        g = mix(g, INK_C[1], t);
        b = mix(b, INK_C[2], t);
      }
    }
    return [r, g, b];
  };
}

// --- the ink ---
// The surface callback of the printed quads: a soft vertical gradient so the
// ink reads as print on paper rather than flat plastic, and a faint broken
// grain so the long rules are not perfectly solid.
export function inkSurface(lift) {
  const hemY = PAPER_HEM + lift;
  return (rgb, pos, normal, depth) => {
    let [r, g, b] = rgb;
    const y = pos[1];
    const fade = inkFade(depth);
    // A gentle lift towards the paper colour at the top of the page.
    const t = smoothstep(hemY, PAPER_TOP, y) * 0.1 * fade;
    r = mix(r, PAPER_C[0], t);
    g = mix(g, PAPER_C[1], t);
    b = mix(b, PAPER_C[2], t);
    // A faint broken grain along the line.
    const grain = 0.5 + 0.5 * Math.sin(y * 620);
    const gt = grain * 0.06 * fade;
    r = mix(r, INK_C[0], gt);
    g = mix(g, INK_C[1], gt);
    b = mix(b, INK_C[2], gt);
    return [r, g, b];
  };
}

// --- the picture ---
// The surface callback of the picture block: a small shaded landscape, sky
// over a hill over a dark foreground, so the block reads as a printed
// picture rather than a flat grey rectangle.
export function pictureSurface(lift) {
  const y0 = 34.3;
  const y1 = 34.45;
  return (rgb, pos, normal, depth) => {
    let [r, g, b] = rgb;
    const y = pos[1];
    const v = clamp((y - y0) / (y1 - y0), 0, 1); // 0 at the foot, 1 at the top
    const fade = inkFade(depth);
    // Sky: a pale wash at the top.
    const sky = smoothstep(0.55, 0.95, v);
    r = mix(r, 186, sky * 0.5 * fade);
    g = mix(g, 196, sky * 0.5 * fade);
    b = mix(b, 204, sky * 0.5 * fade);
    // Hill: a darker band across the middle.
    const hill = smoothstep(0.25, 0.55, v) * (1 - smoothstep(0.55, 0.75, v));
    r = mix(r, 96, hill * 0.55 * fade);
    g = mix(g, 104, hill * 0.55 * fade);
    b = mix(b, 90, hill * 0.55 * fade);
    // Foreground: the darkest band at the foot.
    const ground = 1 - smoothstep(0, 0.3, v);
    r = mix(r, 70, ground * 0.6 * fade);
    g = mix(g, 64, ground * 0.6 * fade);
    b = mix(b, 56, ground * 0.6 * fade);
    return [r, g, b];
  };
}