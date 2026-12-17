import React from 'react';
import {spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {ramp, revealIn} from './motion';
import {FONT_DISPLAY, neonGlow, rgba} from './tokens';

/**
 * A glowing container that unfurls from a small seed rectangle, wearing its
 * title on the border like a fieldset legend, then fills with content.
 *
 * Beat structure at 30fps:
 *   f0    seed rect (about 18% of final size) fades up
 *   f2    expands to full W/H over ~13f, easing out, stroke stays hairline
 *   f4    legend chip types in word by word on the top-left border
 *   f14   interior content cross-fades up
 *
 * The stroke is drawn as an inset box-shadow ring, not a border, so it does not
 * thicken while the box scales.
 */
export const NeonPanel: React.FC<{
  width: number;
  height: number;
  accent: string;
  /** Words of the border label, with their landing frames. */
  label?: {text: string; at: number}[];
  labelSize?: number;
  startAt?: number;
  hold?: number;
  outDuration?: number;
  /** Degrees of Y rotation. The reference sits between -14 and +14. */
  rotateY?: number;
  rotateX?: number;
  children?: React.ReactNode;
  /** Frame (relative to startAt) the interior content fades up. */
  contentAt?: number;
}> = ({
  width,
  height,
  accent,
  label,
  labelSize = 30,
  startAt = 0,
  hold = 90,
  outDuration = 7,
  rotateY = 0,
  rotateX = 0,
  children,
  contentAt = 14,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const f = frame - startAt;

  const open = spring({
    frame: f - 2,
    fps,
    config: {damping: 15, mass: 0.6, stiffness: 105},
  });
  const seedScale = 0.18;
  const w = width * (seedScale + (1 - seedScale) * open);
  const h = height * (seedScale + (1 - seedScale) * open);

  const glow = ramp(f, 2, 20, 0.25, 1, 'out');
  const content = ramp(f, contentAt, 12, 0, 1, 'out');
  const out = ramp(f, hold, outDuration, 0, 1, 'in');
  const alive = Math.min(ramp(f, 0, 5, 0, 1, 'out'), 1 - out);
  if (f < 0 || alive <= 0) return null;

  const radius = Math.min(w, h) * 0.09;

  return (
    <div
      style={{
        perspective: 1800,
        opacity: alive,
        filter: out > 0 ? `blur(${out * 12}px)` : undefined,
      }}
    >
      <div
        style={{
          position: 'relative',
          width: w,
          height: h,
          transformStyle: 'preserve-3d',
          transform: `rotateY(${rotateY}deg) rotateX(${rotateX}deg)`,
        }}
      >
        {/* Glass body + neon ring. Ring is an inset shadow so it never thickens. */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: radius,
            // Measured: a HUD card lifts the plate behind it from #080808 to
            // #343434. It is frosted, not smoked. Darkening it here is the
            // single easiest way to make a clone read as wrong.
            background: 'rgba(255, 255, 255, 0.14)',
            backdropFilter: 'blur(9px) brightness(1.15) saturate(1.1)',
            boxShadow: [
              `inset 0 0 0 2px ${rgba(accent, 0.95 * glow)}`,
              neonGlow(accent, 1.1 * glow),
            ].join(', '),
            overflow: 'hidden',
          }}
        >
          <div style={{position: 'absolute', inset: 0, opacity: content}}>
            {children}
          </div>
        </div>

        {/* Legend chip riding the top-left border. */}
        {label ? (
          <div
            style={{
              position: 'absolute',
              left: radius * 0.7,
              top: -labelSize * 0.85,
              display: 'flex',
              gap: labelSize * 0.26,
              alignItems: 'center',
              padding: `${labelSize * 0.16}px ${labelSize * 0.5}px`,
              borderRadius: 999,
              background: 'rgba(0,0,0,0.72)',
              backdropFilter: 'blur(10px)',
              fontFamily: FONT_DISPLAY,
              fontSize: labelSize,
              fontWeight: 500,
              color: accent,
              whiteSpace: 'nowrap',
              textShadow: `0 0 14px ${rgba(accent, 0.7)}`,
            }}
          >
            {label.map((wd, i) => {
              const r = revealIn(f, wd.at, 6);
              return (
                <span
                  key={i}
                  style={{
                    opacity: r.opacity,
                    filter: `blur(${r.blur}px)`,
                    letterSpacing: `${r.tracking}em`,
                    display: 'inline-block',
                  }}
                >
                  {wd.text}
                </span>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
};
