import React from 'react';
import {Easing, interpolate, useCurrentFrame} from 'remotion';
import {theme} from '../engine/theme';
import {display as fontFamily} from '../engine/fonts';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

/**
 * A counter with a FIXED number of digit slots.
 *
 * The existing Counter derives its width from the final value, which cannot work
 * for a placeholder whose value nobody has supplied yet. This takes an explicit
 * `slots` count, renders fixed-width tabular cells, dims leading zeros, and never
 * reflows, so swapping a 2-digit figure for a 4-digit one moves nothing on screen.
 */
export const SlotNumber: React.FC<{
  value: number;
  slots: number;
  from: number;
  to: number;
  fontSize: number;
  unit?: string;
  color?: string;
  unitColor?: string;
  align?: 'center' | 'right';
}> = ({value, slots, from, to, fontSize, unit, color, unitColor, align = 'center'}) => {
  const frame = useCurrentFrame();
  const shown = Math.round(
    interpolate(frame, [from, to], [0, value], {...clamp, easing: Easing.out(Easing.cubic)}),
  );
  const digits = String(shown).padStart(slots, '0').split('');
  const firstSignificant = digits.findIndex((d) => d !== '0');

  return (
    <div style={{display: 'flex', alignItems: 'baseline', justifyContent: align === 'center' ? 'center' : 'flex-end'}}>
      {digits.map((d, i) => {
        // leading zeros stay visible but dim, so short and long values occupy the same slots
        const isLeadingZero = firstSignificant === -1 ? i < slots - 1 : i < firstSignificant;
        return (
          <span
            key={i}
            style={{
              fontFamily,
              fontSize,
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
              width: '0.62em',
              textAlign: 'center',
              color: color ?? theme.ink,
              opacity: isLeadingZero ? 0.15 : 1,
            }}
          >
            {d}
          </span>
        );
      })}
      {unit ? (
        <span
          style={{
            fontFamily,
            fontSize: fontSize * 0.36,
            fontWeight: 600,
            marginLeft: fontSize * 0.1,
            color: unitColor ?? theme.signalAccent,
            letterSpacing: '0.04em',
          }}
        >
          {unit}
        </span>
      ) : null}
    </div>
  );
};
