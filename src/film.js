// The film's rate and length. This is the ONLY place they live: every other
// module imports them from here, so the rate can change in one edit and the
// whole film follows. No Node imports; browser-safe.

export const FPS = 60;
export const FRAMES = 1800;
export const DURATION = FRAMES / FPS; // 30