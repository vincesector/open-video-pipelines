import React from 'react';
import {spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {DirectionalBlur} from './DirectionalBlur';
import {ramp} from './motion';
import {neonGlow, rgba} from './tokens';

/**
 * A screen recording or screenshot floated over the shoulder in 3D.
 *
 * What makes this read as depth rather than a sticker:
 *   - a real perspective rotation (rotateY 8-16deg), not a skew
 *   - the card keeps drifting after it lands (a slow rotateY oscillation),
 *     so it never sits dead-still
 *   - a bright rim on the leading edge and a dark, blurred bed behind it
 */
export const PerspectiveCard: React.FC<{
  width: number;
  height: number;
  accent?: string;
  startAt?: number;
  hold?: number;
  outDuration?: number;
  /** Resting rotation. Negative leans the right edge away from camera. */
  rotateY?: number;
  rotateX?: number;
  /** How far the card travels in from, in px, along its own normal. */
  travelZ?: number;
  /**
   * Idle drift amplitude in degrees. Defaults to 0 and should stay there.
   * Every held graphic in the reference is pixel-frozen — I measured a bbox
   * identical across 16 consecutive frames. Adding an idle float is the most
   * common way a rebuild of this style gives itself away.
   */
  drift?: number;
  children: React.ReactNode;
}> = ({
  width,
  height,
  accent = '#FFFFFF',
  startAt = 0,
  hold = 110,
  outDuration = 7,
  rotateY = -12,
  rotateX = 4,
  travelZ = 420,
  drift = 0,
  children,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const f = frame - startAt;

  const posAt = (ff: number) => {
    const s = spring({
      frame: ff,
      fps,
      config: {damping: 16, mass: 0.8, stiffness: 95},
    });
    return {z: -travelZ * (1 - s), y: 60 * (1 - s), s};
  };
  const now = posAt(f);
  const prev = posAt(f - 1);

  const wobble = drift
    ? Math.sin((f / fps) * 0.9) * drift
    : 0;
  const wobbleX = drift ? Math.cos((f / fps) * 0.7) * drift * 0.5 : 0;

  const out = ramp(f, hold, outDuration, 0, 1, 'in');
  const alive = Math.min(now.s, 1 - out);
  if (f < 0 || alive <= 0) return null;

  return (
    <div style={{perspective: 2000, opacity: alive}}>
      <DirectionalBlur vx={0} vy={now.y - prev.y} strength={0.9}>
        <div
          style={{
            width,
            height,
            transformStyle: 'preserve-3d',
            transform: [
              `translateY(${now.y}px)`,
              `translateZ(${now.z}px)`,
              `rotateY(${rotateY + wobble}deg)`,
              `rotateX(${rotateX + wobbleX}deg)`,
            ].join(' '),
            borderRadius: 22,
            overflow: 'hidden',
            background: '#05070C',
            border: `1px solid ${rgba(accent, 0.4)}`,
            boxShadow: [
              '0 40px 90px rgba(0,0,0,0.75)',
              neonGlow(accent, 0.55),
              'inset 0 1px 0 rgba(255,255,255,0.22)',
            ].join(', '),
            filter: out > 0 ? `blur(${out * 10}px)` : undefined,
          }}
        >
          {children}
        </div>
      </DirectionalBlur>
    </div>
  );
};
