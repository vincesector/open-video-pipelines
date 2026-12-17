import React from 'react';
import {interpolate, useCurrentFrame} from 'remotion';
import {rgba} from './tokens';

/**
 * Bars that grow in on a stagger, for `chartData` assets that have no image
 * behind them. Real charts in the reference draw themselves (a stroke-dash
 * reveal over ~60 frames); this is the bar equivalent.
 */
export const MiniChart: React.FC<{
  accent: string;
  startAt?: number;
  values?: number[];
}> = ({accent, startAt = 0, values}) => {
  const frame = useCurrentFrame();
  const bars = values ?? [38, 55, 44, 72, 61, 88, 70, 96, 82, 100, 91, 76];
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        padding: '18% 7% 9%',
        display: 'flex',
        alignItems: 'flex-end',
        gap: '1.4%',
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
