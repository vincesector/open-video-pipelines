import React from 'react';
import {measureText} from '@remotion/layout-utils';
import {useCurrentFrame} from 'remotion';
import {DirectionalBlur} from './DirectionalBlur';
import {ramp, revealIn, type RevealStyle} from './motion';
import {FONT_DISPLAY, neonGlowFilter, rgba} from './tokens';

export type PillWord = {text: string; at: number};

/**
 * The signature device, rebuilt from a frame-by-frame read of the source.
 *
 * The build order matters and is NOT "slide in and grow":
 *
 *   f0-2    a vertical light sliver appears at the pill's own CENTRE,
 *           roughly 20px wide by the pill's full height, heavily motion blurred
 *   f2-6    it rounds into a minimum capsule, width == height (a circle)
 *   f6-22   the capsule expands on scaleX ABOUT ITS CENTRE, ease-out, and the
 *           centre never moves
 *   then    each new word widens the capsule again; the width chases content
 *
 * The accent glyph on the left cap fades in on its own, before the capsule has
 * a body. It is not part of the capsule.
 *
 * Exit is a 7-frame blur-and-fade, or a collapse back to the sliver. Never a
 * slide, never a scale-down.
 */
export const NeonPill: React.FC<{
  words: PillWord[];
  accent: string;
  fontSize?: number;
  fontWeight?: number;
  startAt?: number;
  hold?: number;
  outDuration?: number;
  /** 'fade' = 7-frame blur out. 'collapse' = shrink back to the seed sliver. */
  exit?: 'fade' | 'collapse';
  reveal?: RevealStyle;
  /** Optional accent mark on the left cap. Fades in ahead of the capsule. */
  glyph?: React.ReactNode;
}> = ({
  words,
  accent,
  fontSize = 46,
  fontWeight = 500,
  startAt = 0,
  hold = 60,
  outDuration = 7,
  exit = 'fade',
  reveal = 'tracking',
  glyph,
}) => {
  const frame = useCurrentFrame();
  const f = frame - startAt;

  const height = fontSize * 1.95;
  const padX = fontSize * 0.72;
  const seedW = Math.max(14, fontSize * 0.42);

  const widthOf = (count: number) => {
    if (count <= 0) return height;
    const text = words.slice(0, count).map((w) => w.text).join(' ');
    return (
      measureText({
        text,
        fontFamily: 'Outfit',
        fontSize,
        fontWeight: String(fontWeight),
      }).width +
      padX * 2
    );
  };

  /** Width of the capsule at any frame, including the seed and rounding phases. */
  const widthAt = (ff: number) => {
    if (ff < 2) return seedW;
    // Round out to a circle over 4 frames.
    const round = ramp(ff, 2, 4, seedW, height, 'out');
    if (ff < 6) return round;
    const landed = words.filter((w) => w.at <= ff).length;
    if (landed === 0) return height;
    const cur = words[landed - 1];
    const from = landed === 1 ? height : widthOf(landed - 1);
    // 16-frame ease-out for the first word, 10 for each subsequent one.
    const dur = landed === 1 ? 16 : 10;
    return ramp(ff, Math.max(6, cur.at), dur, from, widthOf(landed), 'out');
  };

  const width = widthAt(f);
  const vx = width - widthAt(f - 1);

  const lastAt = words.length ? words[words.length - 1].at : 0;
  const outStart = lastAt + hold;
  const out = ramp(f, outStart, outDuration, 0, 1, 'in');
  const alive = 1 - out;
  if (f < 0 || alive <= 0) return null;

  const collapse = exit === 'collapse' ? 1 - out : 1;
  const drawW = Math.max(seedW, width * collapse);
  const radius = height / 2;

  return (
    <div
      style={{
        position: 'relative',
        height,
        display: 'flex',
        justifyContent: 'center',
        opacity: exit === 'fade' ? alive : 1,
        filter: exit === 'fade' && out > 0 ? `blur(${out * 14}px)` : undefined,
      }}
    >
      {/* The capsule expands about its own centre, so the wrapper is centred
          and only its width changes. The centre pixel never moves. */}
      <DirectionalBlur vx={vx} vy={0} strength={0.5}>
        <div style={{position: 'relative', width: drawW, height}}>
          {/* Frosted body. Lifts the plate behind it rather than darkening it. */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: radius,
              background: 'rgba(255,255,255,0.13)',
              backdropFilter: 'blur(12px) brightness(1.12) saturate(1.05)',
            }}
          />

          {/* Stroke as an SVG so it can carry a gradient. Redrawn at the current
              width each frame — never scaled, so the caps never smear. */}
          <svg
            width={drawW}
            height={height}
            viewBox={`0 0 ${drawW} ${height}`}
            style={{
              position: 'absolute',
              inset: 0,
              overflow: 'visible',
              filter: neonGlowFilter(accent, 0.85),
            }}
          >
            <defs>
              <linearGradient id={`pill-${accent.replace('#', '')}`} x1="0" x2="1">
                <stop offset="0" stopColor={accent} />
                <stop offset="0.55" stopColor={accent} stopOpacity={0.85} />
                <stop offset="1" stopColor="#FFFFFF" />
              </linearGradient>
            </defs>
            <rect
              x={2}
              y={2}
              width={Math.max(0, drawW - 4)}
              height={height - 4}
              rx={Math.max(0, radius - 2)}
              fill="none"
              stroke={`url(#pill-${accent.replace('#', '')})`}
              strokeWidth={3.5}
            />
          </svg>

          {/* Words. Only blur, opacity and tracking — no slide, no scale. */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: fontSize * 0.24,
              whiteSpace: 'nowrap',
              fontFamily: FONT_DISPLAY,
              fontSize,
              fontWeight,
              color: '#FFFFFF',
            }}
          >
            {words.map((w, i) => {
              if (f < w.at) return null;
              const r = revealIn(f, w.at, 6, reveal);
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
                  {w.text}
                </span>
              );
            })}
          </div>
        </div>
      </DirectionalBlur>

      {/* Accent glyph, pinned to the left cap. Arrives before the capsule. */}
      {glyph ? (
        <div
          style={{
            position: 'absolute',
            left: `calc(50% - ${drawW / 2}px)`,
            top: -height * 0.08,
            height: height * 1.16,
            opacity: ramp(f, 1, 6, 0, 1, 'out'),
            filter: neonGlowFilter(accent, 0.7),
            transform: 'translateX(-30%)',
          }}
        >
          {glyph}
        </div>
      ) : null}
    </div>
  );
};

/** The bracket mark from the reference: a tall rounded outline with a hook. */
export const PillGlyph: React.FC<{accent: string; height: number}> = ({
  accent,
  height,
}) => (
  <svg height={height} viewBox="0 0 34 100" style={{overflow: 'visible'}}>
    <rect
      x={5}
      y={5}
      width={24}
      height={90}
      rx={12}
      fill="none"
      stroke={accent}
      strokeWidth={9}
      strokeLinecap="round"
    />
  </svg>
);
