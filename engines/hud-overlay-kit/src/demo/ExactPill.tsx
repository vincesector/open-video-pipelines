import React from 'react';
import {AbsoluteFill, Img, staticFile, useCurrentFrame} from 'remotion';
import {LiquidGlass} from '../kit/LiquidGlass';
import {ACCENTS, neonGlowFilter} from '../kit/tokens';

/**
 * 1:1 rebuild of the reference pill reveal.
 *
 * Every number below was measured off the source at 1-frame resolution, not
 * estimated. Frame 0 here == the frame the seed first appears (t=38.200s).
 *
 * GEOMETRY (1080x1920 frame coords)
 *   capsule   x 195 -> 527, y 213 -> 368   (332 x 155, r 77.5)
 *   seed      x 460, i.e. 79.8% across the finished capsule
 *   glyph     x 232 -> 268, y 190 -> 362, stroke 13
 *   text      "access", left edge x 303, optically centred on y 290
 *
 * TIMING (frames @30fps, measured)
 *   f0        a 4px-wide, 81px-tall vertical sliver appears AT THE SEED POINT
 *   f0-f3     the sliver grows to the capsule's full height (81 -> 155)
 *             while barely widening (4 -> 37)
 *   f3-f5     still narrow: 37 -> 60
 *   f5-f8     the capsule SNAPS open, 60 -> 332, under heavy motion blur
 *   f6-f9     "access" resolves inside it
 *   f0-f27    the glyph fades up slowly, across the whole sequence
 *
 * The two things that make it read correctly:
 *  1. The capsule does not expand about its centre. It is anchored at the seed
 *     point, which sits at 80% of the final width, so it unfurls ~80% LEFTWARD
 *     and ~20% right. I had this as a centre expansion and it was visibly wrong.
 *  2. The seed phase is SIX frames of almost nothing, then the whole capsule
 *     arrives in two. It is a snap, not a grow. Ease it evenly and it dies.
 */

const ACCENT = ACCENTS.accent;

const CAP = {left: 195, top: 213, width: 332, height: 155};
const SEED_FRAC = 0.798;
const SEED_X = CAP.left + CAP.width * SEED_FRAC;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeOutStrong = (t: number) => 1 - Math.pow(1 - t, 4.2);

/** The bracket mark: a tall "U" whose right stroke runs full height and whose
 *  left stroke starts lower with a small diagonal shoulder. */
const Glyph: React.FC<{opacity: number}> = ({opacity}) => (
  <svg
    width={36}
    height={172}
    viewBox="0 0 36 172"
    style={{
      position: 'absolute',
      left: 232,
      top: 190,
      overflow: 'visible',
      opacity,
      // Glow scales with the fade, otherwise a 15% glyph still blooms.
      filter: neonGlowFilter(ACCENT, 0.34 * opacity),
    }}
  >
    <path
      d="M 29 2 L 29 152 Q 29 165 17.5 165 Q 6.5 165 6.5 152 L 6.5 40 Q 6.5 30 15 24 L 24 18"
      fill="none"
      stroke="#4FD6FF"
      strokeWidth={12}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ExactPill: React.FC = () => {
  const f = useCurrentFrame();

  // --- capsule width ------------------------------------------------------
  // Measured widths, frames 0-5: 4, 11, 21, 37, 59, 115 px. That is very close
  // to a doubling per frame, NOT an ease — the sliver is accelerating, which is
  // what gives the snap its anticipation.
  const seedW = 4 * Math.pow(115 / 4, clamp01(f / 5));
  // Then 115 -> 332 in about three frames. Measured: 319 on the very next frame.
  const snap = 1 - Math.pow(1 - clamp01((f - 5) / 3), 5);
  const width = f < 5 ? seedW : 115 + (CAP.width - 115) * snap;

  // Height: the sliver grows to the capsule's full height first.
  const height = 81 + easeOut(clamp01(f / 3.4)) * (CAP.height - 81);

  // Anchored at the seed, so it unfurls mostly leftward.
  const left = SEED_X - width * SEED_FRAC;
  const top = CAP.top + (CAP.height - height) / 2;

  // Velocity of the left edge, for the motion blur on the snap.
  const widthPrev = (() => {
    const p = f - 1;
    const sw = 4 * Math.pow(115 / 4, clamp01(p / 5));
    const sn = 1 - Math.pow(1 - clamp01((p - 5) / 3), 5);
    return p < 5 ? sw : 115 + (CAP.width - 115) * sn;
  })();
  const vx = (width - widthPrev) * SEED_FRAC;

  // --- text ---------------------------------------------------------------
  const tt = clamp01((f - 6) / 3.5);
  const te = easeOut(tt);
  const textOpacity = 0.3 + 0.7 * te;
  const textBlur = 10 * (1 - te);
  const textTrack = 0.32 * (1 - te);

  // --- glyph --------------------------------------------------------------
  // Measured glyph energy, normalised: rel3 0.11, rel6 0.37, rel10 0.64,
  // rel15 0.89, rel27 1.00 — essentially linear to ~rel17, then a slow creep.
  const glyphOpacity = clamp01(f / 17) * 0.94 + clamp01((f - 17) / 10) * 0.06;

  const plate = <Img src={staticFile('plate.png')} style={{width: 1080, height: 1920}} />;

  return (
    <AbsoluteFill style={{background: '#000'}}>
      {plate}

      {/* Horizontal-only smear for the snap. CSS blur() is isotropic and takes a
          single length — the two-value form is silently invalid — so the
          directional blur has to come from an SVG filter. */}
      <svg width={0} height={0} style={{position: 'absolute'}}>
        {Array.from({length: 27}, (_, i) => (
          <filter key={i} id={`snapblur-${i}`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation={`${i} 0`} />
          </filter>
        ))}
      </svg>

      {f >= 0 ? (
        <>
          {/* Blurred smear during the snap. Without this the capsule reads as a
              jump cut — the source frame at f6 is almost entirely smear. */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              filter:
                Math.abs(vx) > 1
                  ? `url(#snapblur-${Math.round(Math.min(12, Math.abs(vx) * 0.2))})`
                  : undefined,
            }}
          >
            <LiquidGlass
              x={left}
              y={top}
              width={width}
              height={height}
              radius={height / 2}
              backdrop={plate}
              strength={-34}
              blur={2}
              saturate={1.15}
              brightness={1.5}
              tint="rgba(198,224,255,0.17)"
              grain={false}
              lightFrom={200}
            />

            {/* Neon stroke: accent on the left, washing to white on the right. */}
            <svg
              width={width + 40}
              height={height + 40}
              viewBox={`0 0 ${width + 40} ${height + 40}`}
              style={{
                position: 'absolute',
                left: left - 20,
                top: top - 20,
                overflow: 'visible',
                filter: neonGlowFilter(ACCENT, 1.25),
              }}
            >
              <defs>
                <linearGradient id="pillStroke" x1="0" x2="1">
                  <stop offset="0" stopColor={ACCENT} />
                  <stop offset="0.4" stopColor="#8FDBFF" />
                  <stop offset="1" stopColor="#F4FAFF" />
                </linearGradient>
              </defs>
              <rect
                x={20}
                y={20}
                width={width}
                height={height}
                rx={height / 2}
                fill="none"
                stroke="url(#pillStroke)"
                strokeWidth={3.5}
              />
            </svg>
          </div>

          <Glyph opacity={glyphOpacity} />

          {f >= 6 ? (
            <div
              style={{
                position: 'absolute',
                left: 303,
                top: CAP.top,
                height: CAP.height,
                display: 'flex',
                alignItems: 'center',
                fontFamily: 'Outfit, sans-serif',
                fontSize: 68,
                fontWeight: 400,
                color: '#FFFFFF',
                opacity: textOpacity,
                filter: `blur(${textBlur}px)`,
                letterSpacing: `${textTrack}em`,
                textShadow: '0 0 18px rgba(255,255,255,0.35)',
              }}
            >
              access
            </div>
          ) : null}
        </>
      ) : null}
    </AbsoluteFill>
  );
};
