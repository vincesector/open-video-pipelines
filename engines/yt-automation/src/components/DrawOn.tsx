import React from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

/**
 * Generic strokeDashoffset reveal for any SVG path (routes, connectors, leader
 * lines, chart lines). Renders a bare <path> — drop it inside whatever <svg>
 * viewBox the caller is already using. `length` is the path's approximate
 * pixel length (author-supplied, like the rest of this codebase's DrawPath
 * pattern) so the draw-on duration can be derived from a real px/s speed
 * without needing a DOM measurement pass.
 */
export const DrawOn: React.FC<{
  d: string;
  length: number;
  startFrame: number;
  speedPxPerSec?: number;
  stroke?: string;
  strokeWidth?: number;
  style?: React.CSSProperties;
}> = ({d, length, startFrame, speedPxPerSec = 600, stroke = '#1E2126', strokeWidth = 2.5, style}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const durationInFrames = Math.max(1, (length / speedPxPerSec) * fps);
  const p = interpolate(frame, [startFrame, startFrame + durationInFrames], [0, 1], clamp);

  return (
    <path
      d={d}
      fill="none"
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      pathLength={100}
      strokeDasharray={100}
      strokeDashoffset={100 * (1 - p)}
      style={style}
    />
  );
};
