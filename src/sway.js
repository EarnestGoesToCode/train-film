// The coach sway: one slow roll and one faster jiggle, read by the scene so
// the selected coach's shell and the cabin contents move together. The roll is
// about the x axis through [coachX(t), axisY, 0]; the lift is straight up.
// Deterministic and smooth: seconds in, numbers out. No Node imports;
// browser-safe. No Math.random.

const TAU = Math.PI * 2;

// The one set of numbers.
export const SWAY = Object.freeze({
  rollAmt: 0.018, // radians, the slow roll
  rollHz: 0.57,
  roll2Amt: 0.0035, // radians, the small secondary oscillation
  roll2Hz: 1.93,
  liftAmt: 0.012, // metres, the vertical jiggle
  liftHz: 2.3,
  axisY: 34.4, // the roll axis height: the middle of the coach
});

// The sway at time t: { roll, lift }. Bounded: |roll| <= rollAmt + roll2Amt,
// |lift| <= liftAmt. The secondary roll is incommensurate with the main one,
// so the pair never repeats exactly over the film.
export function swayAt(t) {
  const roll =
    SWAY.rollAmt * Math.sin(TAU * SWAY.rollHz * t) +
    SWAY.roll2Amt * Math.sin(TAU * SWAY.roll2Hz * t + 1.7);
  const lift = SWAY.liftAmt * Math.sin(TAU * SWAY.liftHz * t);
  return { roll, lift };
}

// The sway transform of the coach centred on cx at time t, as plain numbers:
// a roll about the x axis through [cx, axisY, 0] and a vertical lift.
export function coachSway(cx, t) {
  const { roll, lift } = swayAt(t);
  return {
    cx,
    y0: SWAY.axisY,
    cos: Math.cos(roll),
    sin: Math.sin(roll),
    lift,
  };
}

// Maps one world point through a coachSway transform. The roll is about the x
// axis, so x is untouched; y and z rotate about (y0, 0) and y gains the lift.
export function swayPoint(p, s) {
  const dy = p[1] - s.y0;
  return [
    p[0],
    s.y0 + dy * s.cos - p[2] * s.sin + s.lift,
    dy * s.sin + p[2] * s.cos,
  ];
}

// Maps every point of one face through the transform; the input face is not
// changed. A face.surface callback is wrapped so the position it is handed is
// inverse-transformed back to the face's local coordinates: the bevel shading
// sticks to the shape instead of sliding with the sway.
export function swayFace(f, s) {
  const g = { ...f, pts: f.pts.map((p) => swayPoint(p, s)) };
  if (f.surface) {
    g.surface = (rgb, pos, normal, depth, cam) => {
      const dy = pos[1] - s.y0 - s.lift;
      const local = [
        pos[0],
        s.y0 + dy * s.cos + pos[2] * s.sin,
        -dy * s.sin + pos[2] * s.cos,
      ];
      return f.surface(rgb, local, normal, depth, cam);
    };
  }
  return g;
}