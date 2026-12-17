import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
import {theme} from '../engine/theme';
import {display as fontFamily, mono} from '../engine/fonts';

/** Re-exported so scenes can keep importing `mono` from the kit. */
export {mono};

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.22, 1, 0.36, 1);

/**
 * THE CARD SURFACE — every panel, chip and container in the block uses this.
 *
 * Semi-transparent panels let the artwork show through and read as washed out and
 * low-contrast against the plates. This is OPAQUE near-black with a coloured gradient
 * washing in from one corner, plus a real drop shadow so the card separates from the
 * scene behind it instead of dissolving into it.
 *
 * `tint` is the corner wash colour: violet by default, amber for accented/active
 * surfaces, magenta for the comparison B-side.
 */
export const CARD_BASE = '#16131F';

export const cardBg = (tint: 'violet' | 'amber' | 'magenta' | 'none' = 'violet'): string => {
  const wash =
    tint === 'amber'
      ? 'rgba(255,162,60,0.34), rgba(255,162,60,0.11)'
      : tint === 'magenta'
        ? 'rgba(242,86,158,0.32), rgba(242,86,158,0.10)'
        : tint === 'none'
          ? 'rgba(255,255,255,0.05), rgba(255,255,255,0.02)'
          : 'rgba(130,87,196,0.40), rgba(130,87,196,0.13)';
  const [a, b] = wash.split('), ').map((x, i) => (i === 0 ? `${x})` : x));
  return `radial-gradient(125% 135% at 100% 0%, ${a} 0%, ${b} 30%, rgba(0,0,0,0) 64%), ${CARD_BASE}`;
};

/** Lifts the card off the scene. Without this the panels read as flat stickers. */
export const CARD_SHADOW = '0 22px 48px rgba(0,0,0,0.62), 0 3px 10px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.06)';
export const CARD_SHADOW_SM = '0 10px 22px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.05)';
export const CARD_HAIRLINE = '1px solid rgba(255,255,255,0.07)';

/** Convenience: the whole surface treatment as one spreadable style object. */
export const cardSurface = (
  tint: 'violet' | 'amber' | 'magenta' | 'none' = 'violet',
  small = false,
): React.CSSProperties => ({
  background: cardBg(tint),
  boxShadow: small ? CARD_SHADOW_SM : CARD_SHADOW,
  border: CARD_HAIRLINE,
});

/**
 * A pinned monospace chip: tool calls, filenames, status badges.
 * This is the block's standard label unit, so every scene reads as one system.
 */
export const Chip: React.FC<{
  children: React.ReactNode;
  start: number;
  end?: number;
  x: number;
  y: number;
  accent?: boolean;
  small?: boolean;
}> = ({children, start, end, x, y, accent, small}) => {
  const frame = useCurrentFrame();
  if (frame < start) return null;
  if (end !== undefined && frame > end) return null;

  const enter = interpolate(frame, [start, start + 12], [0, 1], {...clamp, easing: ease});
  const exit = end !== undefined ? interpolate(frame, [end - 8, end], [1, 0], {...clamp, easing: ease}) : 1;
  const opacity = Math.min(enter, exit);
  const rise = interpolate(enter, [0, 1], [14, 0], clamp);

  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        opacity,
        transform: `translateY(${rise.toFixed(2)}px)`,
        fontFamily: mono,
        fontSize: small ? 22 : 26,
        letterSpacing: '0.01em',
        color: accent ? theme.signalAccent : theme.ink,
        ...cardSurface(accent ? 'amber' : 'violet', true),
        borderRadius: 8,
        padding: small ? '8px 14px' : '11px 18px',
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </div>
  );
};

/** Section title, pinned top-left inside safe area. */
export const SceneTitle: React.FC<{stage: string; title: string; start?: number; end?: number}> = ({
  stage,
  title,
  start = 8,
  end,
}) => {
  const frame = useCurrentFrame();
  if (frame < start) return null;
  if (end !== undefined && frame > end) return null;
  const enter = interpolate(frame, [start, start + 12], [0, 1], {...clamp, easing: ease});
  const exit = end !== undefined ? interpolate(frame, [end - 8, end], [1, 0], {...clamp, easing: ease}) : 1;
  const opacity = Math.min(enter, exit);
  const rise = interpolate(enter, [0, 1], [16, 0], clamp);

  return (
    <div
      style={{
        position: 'absolute',
        left: theme.safeArea.left,
        top: theme.safeArea.top,
        opacity,
        transform: `translateY(${rise.toFixed(2)}px)`,
      }}
    >
      <div style={{...theme.type.overline, fontFamily, color: theme.signalAccent, textTransform: 'uppercase'}}>
        {stage}
      </div>
      <div style={{...theme.type.h1, fontFamily, color: theme.ink, marginTop: 10, lineHeight: 1}}>{title}</div>
    </div>
  );
};

export const Vignette: React.FC = () => (
  <AbsoluteFill
    style={{
      background: 'radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 45%, rgba(11,7,25,0.55) 100%)',
      pointerEvents: 'none',
    }}
  />
);

/**
 * Film grain. The seed cycles through a fixed set so the noise field BOILS like
 * film stock rather than sliding as one sheet; a fixed set keeps the browser's
 * filter cache warm so it costs almost nothing. `id` must be unique per scene,
 * otherwise two scenes' filters collide in the same document.
 */
const GRAIN_SEEDS = 6;

export const Grain: React.FC<{id: string; opacity?: number}> = ({id, opacity = 0.3}) => {
  const frame = useCurrentFrame();
  const seed = frame % GRAIN_SEEDS;
  const tx = Math.sin(frame * 0.7) * 9;
  const ty = Math.cos(frame * 0.53) * 9;
  return (
    <AbsoluteFill style={{pointerEvents: 'none', opacity, mixBlendMode: 'overlay'}}>
      <svg width="100%" height="100%" style={{transform: `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px)`}}>
        <filter id={`grain-${id}-${seed}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} seed={seed} stitchTiles="stitch" />
        </filter>
        <rect width="112%" height="112%" x="-6%" y="-6%" filter={`url(#grain-${id}-${seed})`} />
      </svg>
    </AbsoluteFill>
  );
};
