import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {ramp} from './motion';

export type FocusState = {
  at: number;        // frame the change starts
  dur?: number;      // frames to ramp, default 10
  /**
   * Global blur on the plate. Measured at sigma ~6px at 1080 width, ramping in
   * over 30 frames and out over 32. Used exactly once in 104s, for a 9.5s beat
   * where the graphics had to own the frame. When a graphic only needs 3-5s the
   * plate is left alone.
   */
  bgBlur?: number;
  /**
   * Black rectangle in the graphics slot. 0.40 measures as background x0.60.
   * Requires a `subject` layer, or it dims the person too.
   */
  bgDim?: number;
  /**
   * Blur on the cut-out subject while the background stays sharp. Measured once
   * across the four references, on a hero line, paired with a 1.45x off-centre
   * punch and a dim.
   *
   * It is a ROTO LAYER BLUR, not a focus pull. Proof: hair strands that escaped
   * the matte stay sharp about 20px from a hair mass that is heavily blurred —
   * same depth, opposite treatment, which no lens can do. Acutance inside the
   * matte goes 47 -> 3 while the strands outside hold 25 -> 20.
   *
   * So this move is cheap and repeatable: you already have the subject layer
   * for the behind-the-subject compositing, just blur it. Sigma ~6px at 1080,
   * and exit on a hard cut rather than ramping back.
   */
  fgBlur?: number;
  hudBlur?: number;
};

const at = (frame: number, states: FocusState[], key: keyof Omit<FocusState, 'at' | 'dur'>) => {
  let v = 0;
  let from = 0;
  for (const s of states) {
    const target = s[key] ?? from;
    if (frame >= s.at) {
      v = ramp(frame, s.at, s.dur ?? 10, from, target, 'inOut');
      if (frame >= s.at + (s.dur ?? 10)) from = target;
    }
  }
  return v;
};

/**
 * Four-plane compositor, in the order the reference actually composites:
 *
 *   plate    — the footage. Only ever blurred globally, never graded.
 *   graphics — panels, pills, chips, AND the dim/lift rectangles.
 *   subject  — the plate masked by an alpha matte, so everything in `graphics`
 *              passes behind the person.
 *   captions — always in front of everything.
 *
 * THE RULE THAT DECIDES THE WHOLE DESIGN, measured across all four reference
 * videos: **every scene graphic goes BEHIND the subject.** Pills, chips, logos,
 * cards, UI panels, charts and neon frames are all cut by her hair. Only
 * captions and full-screen b-roll sit in front. An earlier version of this file
 * called the matte optional; it is not, it is the core of the style.
 *
 * THE ELEGANT CONSEQUENCE: because the dim lives in the `graphics` slot, it
 * needs no mask of its own. A plain black rectangle there darkens the plate and
 * is itself covered by the subject layer, so the person stays at full exposure
 * for free. Measured: background x0.60, subject x0.95, and a ratio map of the
 * two frames traces her silhouette exactly. The footage is never graded.
 *
 * WITHOUT A MATTE the dim will darken the subject too, which is wrong for this
 * style. If you have no matte, set `bgDim` to 0 and rely on blur alone.
 */
export const DepthStack: React.FC<{
  plate: React.ReactNode;
  hud: React.ReactNode;
  subject?: React.ReactNode;
  focus: FocusState[];
  vignette?: number;
}> = ({plate, hud, subject, focus, vignette = 0.55}) => {
  const frame = useCurrentFrame();
  const bgBlur = at(frame, focus, 'bgBlur');
  const bgDim = at(frame, focus, 'bgDim');
  const fgBlur = at(frame, focus, 'fgBlur');
  const hudBlur = at(frame, focus, 'hudBlur');

  return (
    <AbsoluteFill style={{backgroundColor: '#000'}}>
      <AbsoluteFill
        style={{
          filter: bgBlur > 0.05 ? `blur(${bgBlur}px)` : undefined,
          transform: bgBlur > 0.05 ? 'scale(1.04)' : undefined, // hide blurred edges
        }}
      >
        {plate}
      </AbsoluteFill>

      {/* The dim sits in the graphics slot, below the subject, so the person is
          spared without needing a mask of her own. */}
      <AbsoluteFill
        style={{backgroundColor: '#000', opacity: bgDim, pointerEvents: 'none'}}
      />

      <AbsoluteFill
        style={{filter: hudBlur > 0.05 ? `blur(${hudBlur}px)` : undefined}}
      >
        {hud}
      </AbsoluteFill>

      {/* The subject cut-out. Everything above is behind her. */}
      {subject ? (
        <AbsoluteFill
          style={{filter: fgBlur > 0.05 ? `blur(${fgBlur}px)` : undefined}}
        >
          {subject}
        </AbsoluteFill>
      ) : null}

      {vignette > 0 ? (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            background: `radial-gradient(120% 78% at 50% 46%, rgba(0,0,0,0) 42%, rgba(0,0,0,${vignette}) 100%)`,
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
};
