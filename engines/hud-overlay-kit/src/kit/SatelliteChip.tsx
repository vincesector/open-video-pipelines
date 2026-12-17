import React from 'react';
import {useCurrentFrame} from 'remotion';
import {DirectionalBlur} from './DirectionalBlur';
import {ramp} from './motion';
import {FONT_DISPLAY, rgba} from './tokens';

/**
 * The small frosted chips that fly out of a NeonPill and park around it
 * ("ETFs", "indices", "+200 US stocks").
 *
 * They travel from the parent's centre to their resting offset over ~9 frames
 * with a light overshoot, smeared by directional blur the whole way. Staggered
 * 3 frames apart — any tighter and they read as one blob.
 */
export const SatelliteChip: React.FC<{
  label: string;
  /** Resting position relative to the anchor point, in px. */
  dx: number;
  dy: number;
  startAt: number;
  fontSize?: number;
  accent?: string;
  /** Glass chip (default) or a solid accent chip. */
  variant?: 'glass' | 'accent';
  hold?: number;
  outDuration?: number;
}> = ({
  label,
  dx,
  dy,
  startAt,
  fontSize = 26,
  accent = '#FFFFFF',
  variant = 'glass',
  hold = 70,
  outDuration = 7,
}) => {
  const frame = useCurrentFrame();
  const f = frame - startAt;

  // Ease-out, not a spring. Nothing in the reference overshoots except the
  // circular logo tokens, and those only by 2.8%.
  const at = (ff: number) => {
    const s = ramp(ff, 0, 9, 0, 1, 'out');
    return {x: dx * s, y: dy * s};
  };

  const now = at(f);
  const prev = at(f - 1);
  const out = ramp(f, hold, outDuration, 0, 1, 'in');
  const alive = Math.min(ramp(f, 0, 5, 0, 1, 'out'), 1 - out);
  if (f < 0 || alive <= 0) return null;

  const isAccent = variant === 'accent';

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        transform: `translate(${now.x}px, ${now.y}px)`,
        opacity: alive,
      }}
    >
      <DirectionalBlur vx={now.x - prev.x} vy={now.y - prev.y}>
        <div
          style={{
            fontFamily: FONT_DISPLAY,
            fontSize,
            fontWeight: 500,
            color: isAccent ? '#000' : '#FFF',
            padding: `${fontSize * 0.42}px ${fontSize * 0.78}px`,
            borderRadius: 999,
            whiteSpace: 'nowrap',
            background: isAccent ? accent : 'rgba(255,255,255,0.14)',
            backdropFilter: 'blur(16px)',
            border: `1px solid ${
              isAccent ? rgba(accent, 0.9) : 'rgba(255,255,255,0.34)'
            }`,
            boxShadow: isAccent
              ? `0 0 24px ${rgba(accent, 0.55)}`
              : '0 0 22px rgba(255,255,255,0.22), inset 0 1px 0 rgba(255,255,255,0.35)',
            transform: `translate(-50%, -50%)`,
          }}
        >
          {label}
        </div>
      </DirectionalBlur>
    </div>
  );
};
