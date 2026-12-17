import React from 'react';
import {useCurrentFrame} from 'remotion';
import {EASE} from './motion';

/**
 * Per-CHARACTER text cascade. The highest-value single component in the style.
 *
 * Measured off the reference on "Excluding stablecoins" (21 chars, 13-14 frames
 * end to end): each glyph runs blur 14px -> 0, opacity 0.55 -> 1, and colour
 * #8A8A8A -> #FFFFFF over ~5 frames, staggered ~0.45 frames apart, left to
 * right. The soft drop shadow lands a frame BEFORE the glyphs resolve, which is
 * why the line reads as arriving rather than appearing.
 *
 * The exit is the identical cascade played backwards, and it is roughly twice
 * as fast: 0.23s out against 0.45-0.73s in. That asymmetry is a large part of
 * why the reference feels crisp instead of floaty. Do not make them symmetric.
 */
export const CharCascade: React.FC<{
  text: string;
  startAt: number;
  /** Frames between consecutive characters. */
  stagger?: number;
  /** Frames for a single character to resolve. */
  charDur?: number;
  /** Frame the exit cascade begins. Omit to hold indefinitely. */
  exitAt?: number;
  fontSize: number;
  fontFamily: string;
  fontWeight?: number;
  color?: string;
  ghostColor?: string;
  style?: React.CSSProperties;
}> = ({
  text,
  startAt,
  stagger = 0.45,
  charDur = 5,
  exitAt,
  fontSize,
  fontFamily,
  fontWeight = 600,
  color = '#FFFFFF',
  ghostColor = '#8A8A8A',
  style,
}) => {
  const frame = useCurrentFrame();
  const chars = [...text];

  return (
    <span
      style={{
        fontFamily,
        fontSize,
        fontWeight,
        lineHeight: 0.99,
        whiteSpace: 'pre-wrap',
        textShadow: '0 4px 24px rgba(0,0,0,0.7)',
        ...style,
      }}
    >
      {chars.map((c, i) => {
        const inT = Math.min(
          1,
          Math.max(0, (frame - (startAt + i * stagger)) / charDur),
        );
        // Exit runs right-to-left at ~2x speed.
        const outT =
          exitAt === undefined
            ? 0
            : Math.min(
                1,
                Math.max(
                  0,
                  (frame - (exitAt + (chars.length - 1 - i) * stagger * 0.5)) /
                    (charDur * 0.6),
                ),
              );

        const e = EASE.out(inT) * (1 - EASE.in(outT));
        return (
          <span
            key={i}
            style={{
              opacity: 0.55 * Math.min(1, inT * 3) * (1 - outT) + 0.45 * e,
              filter: `blur(${14 * (1 - e)}px)`,
              color: e > 0.98 ? color : ghostColor,
              display: 'inline-block',
              whiteSpace: 'pre',
            }}
          >
            {c}
          </span>
        );
      })}
    </span>
  );
};
