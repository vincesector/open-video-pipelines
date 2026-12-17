import React from 'react';
import {useVideoConfig} from 'remotion';
import {
  Easing,
  Img,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import {bodyFamily, colors, displayFamily, logoSrc, markText, rgba, shape} from './brand';
import {resolveLayout} from './layouts';

export type LogoSpec = {
  /** File under public/logos/ */
  src: string;
  label?: string;
  /** Height as a fraction of frame height. */
  size?: number;
};

type Props = {
  /** Marks to show. Empty means the brand mark from brand.json (logo image, else a monogram circle and the brand name). */
  logos: LogoSpec[];
  from: number;
  to: number;
  /**
   * Which side of frame to occupy. Pick the quiet side (measure its mean luma),
   * where no plate is needed behind the mark.
   */
  side?: 'left' | 'right';
  /**
   * Horizontal CENTRE, normalized. Anchoring by edge pushes marks into the
   * corner; they should sit midway between the frame edge and the subject's
   * face. With a face edge at 0.375, the centre is about 0.19.
   */
  x?: number;
  /** Vertical centre, normalized. */
  y?: number;
  /** 'left': x is the mark's left edge instead of its centre (a corner bug held to the safe margin). */
  anchor?: 'centre' | 'left';
  /** Mark height as a fraction of frame height; default the layout's logo size. A corner bug is about 0.4 of it. */
  size?: number;
  /** 0 starts fully in, for a mark that is part of frame zero. */
  inFrames?: number;
  outFrames?: number;
};

/**
 * Brand marks parked in the empty side of frame.
 *
 * No camera move needed here. A centred subject occupies roughly the middle third,
 * so the outer third is already free. Reframing to open it would cost a 33% upscale
 * on 1080p and buy nothing.
 */
const BrandMark: React.FC<{size: number}> = ({size}) => {
  const src = logoSrc();
  if (src) {
    // A wide wordmark at full logo height would span most of the frame; cap its width.
    return <Img src={src} style={{height: `${size * 100}vh`, width: 'auto', maxWidth: '36vw', objectFit: 'contain'}} />;
  }
  const name = markText();
  if (!name) return null;
  const disc = `${size * 45}vh`;
  return (
    <div style={{display: 'flex', alignItems: 'center', gap: '1.6vh'}}>
      <div
        style={{
          width: disc,
          height: disc,
          borderRadius: '50%',
          backgroundColor: colors.accent,
          color: colors.base,
          fontFamily: displayFamily,
          fontSize: `${size * 25}vh`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {name.charAt(0).toUpperCase()}
      </div>
      <div
        style={{
          fontFamily: displayFamily,
          fontSize: `${size * 27}vh`,
          letterSpacing: 2,
          color: colors.text,
          textShadow: shape.shadow.label,
        }}
      >
        {name}
      </div>
    </div>
  );
};

export const LogoCard: React.FC<Props> = ({
  logos,
  from,
  to,
  side = 'left',
  x,
  y,
  anchor = 'centre',
  size,
  inFrames = 12,
  outFrames = 10,
}) => {
  const frame = useCurrentFrame();
  const {width: fw, height: fh} = useVideoConfig();
  const L = resolveLayout(fw, fh);
  const ax = x ?? L.logo.x;
  const ay = y ?? L.logo.y;
  if (frame < from || frame > to) {
    return null;
  }

  const enter =
    inFrames > 0
      ? interpolate(frame, [from, from + inFrames], [0, 1], {
          easing: Easing.bezier(0.22, 1, 0.36, 1),
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 1;
  const exit = interpolate(frame, [to - outFrames, to], [1, 0], {
    easing: Easing.bezier(0.4, 0, 1, 1),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div
      style={{
        position: 'absolute',
        top: `${ay * 100}%`,
        left: `${(side === 'left' || L.logo.direction === 'row' ? ax : 1 - ax) * 100}%`,
        transform: anchor === 'left' ? 'translate(0, -50%)' : 'translate(-50%, -50%)',
        display: 'flex',
        flexDirection: L.logo.direction,
        gap: L.logo.gap,
        alignItems: 'center',
      }}
    >
      {logos.length === 0 ? (
        <div style={{opacity: Math.min(enter, exit)}}>
          <BrandMark size={size ?? L.logo.size} />
        </div>
      ) : null}
      {logos.map((logo, i) => {
        // 4-frame stagger, straight from the motion blueprint.
        const t =
          Math.min(
            interpolate(enter, [i * 0.14, i * 0.14 + 0.5], [0, 1], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            }),
            exit,
          ) ?? 0;
        return (
          <div
            key={logo.src}
            style={{
              opacity: t,
              transform: `translateX(${(1 - t) * (side === 'left' ? -40 : 40)}px)`,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              alignItems: 'center',
            }}
          >
            <Img
              src={staticFile(`logos/${logo.src}`)}
              style={{
                height: `${(logo.size ?? L.logo.size) * 100}vh`,
                width: 'auto',
                objectFit: 'contain',
              }}
            />
            {logo.label ? (
              <div
                style={{
                  fontFamily: bodyFamily,
                  fontWeight: 700,
                  fontSize: L.logo.direction === 'row' ? 40 : 26,  // vertical cards are read on a phone
                  letterSpacing: 2.5,
                  color: rgba(colors.text, shape.text.label_alpha),
                  textShadow: shape.shadow.label,
                }}
              >
                {logo.label}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
};
