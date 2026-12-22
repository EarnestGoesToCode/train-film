// The train's enamel and steel shading: two reusable, deterministic
// treatments shared by every visible train panel.
//
//   wallBands / bandedWall — large walls get 8-14 horizontal gradient bands
//   instead of per-pixel work: a soft dark occlusion below the sills, the body
//   midtone through the middle, and a broad graduated sky reflection lifting
//   the upper panels. Flat quads, one colour each, so the painter's sort and
//   the winding are untouched and hidden walls cost nothing.
//
//   enamelSurface / steelSurface — face.surface callbacks for the small
//   curved sections (rolled roof shoulders, the cab arch, the nose rounds).
//   They add a slim cool highlight where the surface turns away from the
//   view, a faint sky gradient toward the top of the panel and a subtle
//   brushed machining streak, all anchored to local train coordinates
//   (world x minus the car's origin) — never screen-space noise — so the
//   highlights ride with the car and vary with view and normal.
//
// No Node imports; browser-safe. No Math.random.

// --- the wall bands ---

// The vertical gradient of one wall, as `n` bands from y0 to y1. The bands
// are integer RGB: below the sills they are occluded (darker), the middle
// bands carry the body midtone exactly, and the upper panels lift toward a
// cold sky reflection. Returns { edges, colours }: `edges` has n+1 heights
// (y0 .. y1), `colours` has n [r,g,b] triples, one per band.
export function wallBands(base, y0, y1, n = 10) {
  const edges = [];
  const colours = [];
  for (let i = 0; i <= n; i++) edges.push(y0 + ((y1 - y0) * i) / n);
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1); // 0 at the sill, 1 at the wall top
    // Occlusion below the sills, easing out by mid-height; a gentle sky lift
    // above it. The middle of the wall keeps the body colour exactly.
    let m;
    if (f <= 0.45) m = 0.93 + (0.07 * f) / 0.45;
    else m = 1.0 + (0.1 * (f - 0.45)) / 0.55;
    if (Math.abs(m - 1) < 0.006) m = 1; // the midtone bands stay exact
    colours.push([
      Math.round(base[0] * m),
      Math.round(base[1] * m),
      Math.round(base[2] * m + (f > 0.55 ? (f - 0.55) * 6 : 0)),
    ]);
  }
  return { edges, colours };
}

// One -Z-facing wall rectangle split into band quads. `bands` is the object
// from wallBands; the rectangle is cut at every band edge inside it, so the
// result tiles [ya, yb] exactly with no overlap and no gap. Winding matches
// train.js quadZ: the face normal points -Z, towards the camera.
export function bandedWall(xa, xb, ya, yb, z, bands) {
  const out = [];
  const { edges, colours } = bands;
  for (let i = 0; i < colours.length; i++) {
    const y0 = Math.max(ya, edges[i]);
    const y1 = Math.min(yb, edges[i + 1]);
    if (y1 - y0 < 1e-9) continue;
    out.push({
      pts: [[xb, y0, z], [xa, y0, z], [xa, y1, z], [xb, y1, z]],
      colour: colours[i],
    });
  }
  return out;
}

// --- the curved-section surfaces ---

// The shared per-pixel terms of the two surface callbacks. `pos` and
// `normal` are the smooth.js scratch vectors (refilled per pixel, never
// retained); `cam` is the camera of the frame being drawn. The highlight is
// the grazing term — where the surface turns away from the view — lifted
// towards cool blue, over a faint sky gradient and a brushed streak that is
// anchored to the car's own coordinates (world x minus originX).
function sheen(rgb, pos, normal, cam, originX, cool, brushAmt) {
  let vx = cam.pos[0] - pos[0];
  let vy = cam.pos[1] - pos[1];
  let vz = cam.pos[2] - pos[2];
  const vl = Math.hypot(vx, vy, vz) || 1;
  vx /= vl;
  vy /= vl;
  vz /= vl;
  const nd = Math.abs(normal[0] * vx + normal[1] * vy + normal[2] * vz);
  const graze = 1 - nd; // 0 facing the view, 1 edge-on
  const g2 = graze * graze;
  const lx = pos[0] - originX;
  const brush = Math.sin(lx * 26 + pos[1] * 4) * brushAmt;
  const sky = pos[1] > 33 ? Math.min(1, (pos[1] - 33) / 3.4) * 2.5 : 0;
  const lift = g2 * cool + sky + brush;
  return [rgb[0] + lift * 0.7, rgb[1] + lift * 0.9, rgb[2] + lift * 1.3];
}

// The enamel surface callback of one car or the engine, anchored at its
// origin x: a slim cool highlight on the curved edges, the brushed machining
// faint. Use as face.surface on the smooth nose rounds.
export function enamelSurface(originX) {
  return function enamel(rgb, pos, normal, depth, cam) {
    return sheen(rgb, pos, normal, cam, originX, 15, 1.1);
  };
}

// The steel surface callback of one car or the engine: the same terms with a
// brighter, cooler highlight and crisper machining, for the rolled roof
// shoulders and the cab arch.
export function steelSurface(originX) {
  return function steel(rgb, pos, normal, depth, cam) {
    return sheen(rgb, pos, normal, cam, originX, 24, 1.8);
  };
}