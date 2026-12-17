import React from 'react';
import {interpolate, useCurrentFrame} from 'remotion';
import {FONT_STACK, rgba} from '../kit/tokens';

/** Bars that grow in on a stagger — the "content draws itself" beat. */
export const FakeChart: React.FC<{accent: string; startAt: number}> = ({
  accent,
  startAt,
}) => {
  const frame = useCurrentFrame();
  const bars = [38, 55, 44, 72, 61, 88, 70, 96, 82, 100, 91, 76];
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        padding: '52px 40px 34px',
        display: 'flex',
        alignItems: 'flex-end',
        gap: 12,
        fontFamily: FONT_STACK,
      }}
    >
      {bars.map((h, i) => {
        const g = interpolate(
          frame,
          [startAt + i * 2, startAt + i * 2 + 10],
          [0, 1],
          {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
        );
        return (
          <div
            key={i}
            style={{
              flex: 1,
              height: `${h * g}%`,
              borderRadius: 4,
              background: accent,
              boxShadow: `0 0 18px ${rgba(accent, 0.5)}`,
            }}
          />
        );
      })}
    </div>
  );
};
