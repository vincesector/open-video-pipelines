import React from 'react';
import {Easing, interpolate, useCurrentFrame} from 'remotion';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const textEasing = Easing.bezier(0.22, 1, 0.36, 1);

/**
 * Enter: 12f fade + 16px rise. Exit (if `endFrame` given): 8f fade + 8px fall.
 * Animates ONLY transform/opacity (never font-size/letter-spacing) and
 * settles exactly at rest values — no overshoot, no sub-pixel twitch.
 */
export const TextIn: React.FC<{
  children: React.ReactNode;
  startFrame: number;
  endFrame?: number;
  style?: React.CSSProperties;
}> = ({children, startFrame, endFrame, style}) => {
  const frame = useCurrentFrame();
  const ENTER_DUR = 12;
  const EXIT_DUR = 8;

  if (frame < startFrame) return null;
  if (endFrame !== undefined && frame > endFrame) return null;

  const enter = interpolate(frame, [startFrame, startFrame + ENTER_DUR], [0, 1], {...clamp, easing: textEasing});
  const exit =
    endFrame !== undefined
      ? interpolate(frame, [endFrame - EXIT_DUR, endFrame], [1, 0], {...clamp, easing: textEasing})
      : 1;

  const opacity = Math.min(enter, exit);
  const rise = interpolate(enter, [0, 1], [16, 0], clamp); // enter rises 16px -> 0
  const fall = endFrame !== undefined ? interpolate(exit, [0, 1], [8, 0], clamp) : 0; // exit falls 0 -> 8px
  const translateY = rise + fall;

  return (
    <div style={{opacity, transform: `translateY(${translateY.toFixed(3)}px)`, ...style}}>
      {children}
    </div>
  );
};
