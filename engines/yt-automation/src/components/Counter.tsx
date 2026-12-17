import React from 'react';
import {Easing, interpolate, useCurrentFrame} from 'remotion';
import {theme} from '../engine/theme';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

/**
 * Animated number: 30f count-up ease-out, tabular-nums, fixed-width container
 * (anti-twitch — the digit column never reflows), static unit/label while
 * the digits roll.
 */
export const Counter: React.FC<{
  value: number;
  startFrame: number;
  durationInFrames?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  label?: string;
  style?: React.CSSProperties;
}> = ({value, startFrame, durationInFrames = 30, decimals = 0, prefix = '', suffix = '', label, style}) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [startFrame, startFrame + durationInFrames], [0, 1], {
    ...clamp,
    easing: Easing.out(Easing.cubic),
  });
  const current = value * p;
  const digits = `${prefix}${current.toFixed(decimals)}${suffix}`;
  const maxDigits = `${prefix}${value.toFixed(decimals)}${suffix}`;

  return (
    <div style={{display: 'flex', flexDirection: 'column', alignItems: 'flex-start', ...style}}>
      <div
        style={{
          fontSize: theme.type.heroNumber.fontSize,
          fontWeight: theme.type.heroNumber.fontWeight,
          fontVariantNumeric: 'tabular-nums',
          color: theme.ink,
          lineHeight: 1,
          // Fixed width at the FINAL digit count so the container never reflows mid-count.
          minWidth: `${maxDigits.length}ch`,
        }}
      >
        {digits}
      </div>
      {label ? (
        <div
          style={{
            fontSize: theme.type.label.fontSize,
            fontWeight: theme.type.label.fontWeight,
            color: theme.ink,
            marginTop: 8,
          }}
        >
          {label}
        </div>
      ) : null}
    </div>
  );
};
