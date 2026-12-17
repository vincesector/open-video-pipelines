import {interpolate} from 'remotion';

/**
 * Measured off the reference frame by frame, not guessed.
 *
 * Every position and width curve in the source has a per-frame delta ratio of
 * 0.77-0.86 — a pure exponential decay. There is NO overshoot anywhere in the
 * film, no spring, no bounce. Elements ease out and stop dead. Using a spring
 * here is the single most visible tell that something was rebuilt by someone
 * who did not measure the original.
 */

/** The house curve. r is the per-frame decay ratio: lower = snappier. */
export const expoOut = (t: number, r = 0.82) => {
  // Normalised so expo(0)=0 and expo(1)=1 over `frames` at ratio r.
  const k = Math.log(r);
  return (1 - Math.exp(k * t)) / (1 - Math.exp(k));
};

export const EASE = {
  /** Entrances, widths, positions. The default for almost everything. */
  out: (t: number) => 1 - Math.pow(1 - t, 3),
  /** Exits. */
  in: (t: number) => t * t * t,
  /** Push-ins on B-roll and the dim/defocus ramp. */
  inOut: (t: number) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  /** The measured house curve. */
  expo: (t: number) => expoOut(t * 24, 0.82),
};

type Curve = keyof typeof EASE;

/** interpolate() with a named curve, clamped. Durations are in FRAMES. */
export const ramp = (
  frame: number,
  start: number,
  duration: number,
  from: number,
  to: number,
  curve: Curve = 'expo',
) => {
  const t = Math.min(1, Math.max(0, (frame - start) / duration));
  return from + (to - from) * EASE[curve](t);
};

/**
 * Velocity between this frame and the last, for the motion blur.
 * Feed it the same function that drives the position.
 */
export const velocity1D = (frame: number, fn: (f: number) => number) =>
  fn(frame) - fn(Math.max(0, frame - 1));

/**
 * TRACKING COLLAPSE — the signature text reveal, measured off the reference.
 *
 * A word does not fade in. It is laid out in a "ghost" state at +0.32em
 * letter-spacing, 0.30 opacity and ~5px blur, and then RESOLVES: the tracking
 * collapses to 0 while the blur clears and it reaches full opacity, over 5-6
 * frames. The tail of the line physically pulls inward as it resolves; already
 * resolved words do not move.
 *
 * This is the highest-value detail in the whole style. Blur-and-fade alone
 * looks generic; the tracking collapse is what reads as expensive.
 */
export const GHOST = {opacity: 0.3, tracking: 0.32, blur: 5} as const;

/**
 * Two reveal styles exist in the reference, and they are NOT the same:
 *
 *  'tracking' — ghost state at +0.32em tracking / 0.30 opacity / 5px blur,
 *               resolving over 5-6 frames. The tail of the line physically
 *               pulls in. Richer, slower, better on hero lines.
 *  'blur'     — no tracking change at all: 12px blur and 0.35 opacity clearing
 *               over 3-4 frames. Snappier. Used for running captions.
 *
 * Pick per role. Using 'tracking' everywhere makes captions feel sludgy;
 * using 'blur' everywhere loses the expensive feel on headlines.
 */
export type RevealStyle = 'tracking' | 'blur';

export const revealIn = (
  frame: number,
  start: number,
  dur = 6,
  style: RevealStyle = 'tracking',
) => {
  const d = style === 'blur' ? Math.min(dur, 4) : dur;
  const t = Math.min(1, Math.max(0, (frame - start) / d));
  const e = EASE.out(t);
  if (style === 'blur') {
    return {
      opacity: 0.35 + 0.65 * e,
      blur: 12 * (1 - e),
      tracking: 0,
    };
  }
  return {
    opacity: GHOST.opacity + (1 - GHOST.opacity) * e,
    blur: GHOST.blur * (1 - e),
    /** em units — apply directly to letterSpacing. */
    tracking: GHOST.tracking * (1 - e),
  };
};

/** The same wave played backwards, for exits. */
export const revealOut = (frame: number, start: number, dur = 6) => {
  const t = Math.min(1, Math.max(0, (frame - start) / dur));
  const e = EASE.in(t);
  return {
    opacity: 1 - (1 - GHOST.opacity) * e - GHOST.opacity * Math.max(0, t * 2 - 1),
    blur: GHOST.blur * e,
    tracking: GHOST.tracking * e,
  };
};

export const holdThenFade = (
  frame: number,
  start: number,
  hold: number,
  fadeDur = 8,
) => {
  if (frame < start) return 0;
  if (frame < start + hold) return 1;
  return interpolate(frame, [start + hold, start + hold + fadeDur], [1, 0], {
    extrapolateRight: 'clamp',
  });
};
