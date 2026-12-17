// Small constants every style shares verbatim from the spec's global
// doctrine, plus the ms->frame rounding rule ("round every ms value to the
// nearest frame, minimum visible transition 2 frames").
import type React from 'react';

export const DUAL_SHADOW = '0 4px 24px rgba(0,0,0,0.55), 0 2px 4px rgba(0,0,0,0.40)';

export const TABULAR_NUMS: React.CSSProperties = {fontVariantNumeric: 'tabular-nums'};

// Safe zone, expressed as fractions of the composition so they hold at any
// resolution, not just the 1080x1920 the spec's px numbers assume:
// 97px / 1080 = 0.09 (horizontal margin), 1574px / 1920 = 0.82 (bottom cap),
// 0.155 top cap is already given as a fraction in the spec.
export const SAFE_MARGIN_W = 0.09;
export const SAFE_BOTTOM_MAX_H = 0.82;
export const SAFE_TOP_MIN_H = 0.155;

const MIN_TRANSITION_FRAMES = 2;

export const msToFrames = (ms: number, fps: number): number =>
  Math.max(MIN_TRANSITION_FRAMES, Math.round((ms / 1000) * fps));

/** Same rounding rule, but for the rare 1-frame-minimum cases (a hard cut
 * boundary, not a "visible transition") where the 2-frame floor doesn't apply. */
export const msToFramesUnfloored = (ms: number, fps: number): number => Math.max(1, Math.round((ms / 1000) * fps));
