import React from 'react';
import {Sequence, useCurrentFrame, useVideoConfig} from 'remotion';
import type {FontPairingId} from './fontPairings';
import {resolveLayout} from './layouts';
import {colors, rgba, shape} from './brand';
import {RunningCaption, type Token} from './RunningCaption';
import {sampleTrack, type Track} from './track';
import {revealProgress} from './motionCurves';

export type Cue = {from: number; to: number; tokens: Token[]};

type Props = {
  cues: Cue[];
  pairing?: FontPairingId;
  /** Frame range that gets head-tracked captions. Everything else is fixed. */
  trackedUntil?: number;
  /** Normalized y for fixed captions. Defaults to the layout profile. */
  position?: number;
  /** Frame ranges where the upper frame is busy, so tracked cues drop low. */
  avoidTop?: {from: number; to: number}[];
  /** Frame ranges (e.g. fullscreen scene events) where the head is not on screen, so captions stay fixed regardless of trackedUntil. */
  fixedDuring?: {from: number; to: number}[];
  /** Frame ranges where no caption renders at all, tracked or fixed. */
  silence?: {from: number; to: number}[];
  fontSize?: number;
  accent?: string;
  track: Track;
  videoScale?: number;
  scaleOrigin?: {cx: number; cy: number};
};

/**
 * Caption band, in units of the font size. alpha 0.78 of the base colour takes a white background
 * (245) to about 64, where the accent colour still measures over 5:1. The pads are wider than the
 * feather, so the full alpha holds for about 30 px round every glyph (the line box adds its own air
 * above and below), which is where a contrast check samples the background.
 */
const BAND = {alpha: 0.78, padX: 0.75, padY: 0.4, feather: 0.2};

/**
 * The band behind one cue. It runs inside the cue's Sequence, so its frame is the cue's own: it comes up
 * while the words of the line land, and an empty band is never on screen before its first word.
 */
const Band: React.FC<{size: number; tokens: number; strength: number}> = ({size, tokens, strength}) => {
  const local = useCurrentFrame();
  const up = revealProgress(local, 0, 7 + 1.5 * Math.max(0, tokens - 1));
  return (
    <div
      style={{
        position: 'absolute',
        inset: `${-size * BAND.padY}px ${-size * BAND.padX}px`,
        borderRadius: size * 0.5,
        backgroundColor: rgba(colors.base, BAND.alpha * strength * up),
        filter: `blur(${size * BAND.feather}px)`,
      }}
    />
  );
};

export const CaptionLayer: React.FC<Props> = ({
  cues,
  pairing = 'brand',
  trackedUntil = 0,
  position,
  avoidTop = [],
  fixedDuring = [],
  silence = [],
  fontSize,
  accent,
  track,
  videoScale = 1,
  scaleOrigin,
}) => {
  const {width, height} = useVideoConfig();
  const L = resolveLayout(width, height);
  const size = fontSize ?? Math.round(height * L.caption.size);
  const y = position ?? L.caption.y;

  // Absolute frame. Each cue renders inside a Sequence, and inside a Sequence
  // useCurrentFrame() restarts at 0, so any track lookup done in a child reads
  // the head position from the top of the video instead of now. Sample here,
  // outside the Sequences, and hand the anchor down.
  const absolute = useCurrentFrame();
  const head = sampleTrack(track, absolute);
  const projected = {
    cx: scaleOrigin
      ? scaleOrigin.cx + (head.cx - scaleOrigin.cx) * videoScale
      : head.cx,
    top: scaleOrigin
      ? scaleOrigin.cy + (head.top - scaleOrigin.cy) * videoScale
      : head.top,
    chin: scaleOrigin
      ? scaleOrigin.cy + (head.cy + head.h / 2 - scaleOrigin.cy) * videoScale
      : head.cy + head.h / 2,
  };
  const topBusy = avoidTop.some((r) => absolute >= r.from && absolute <= r.to);

  // text-shadow inherits, so one declaration on the wrapper reaches every
  // glyph. Two shadows: a tight dark one for edge definition, a wide soft one
  // to lift the text off busy background like the neon.
  const shadow = shape.shadow.caption;

  // Footage treatment. Over a full-screen scene the base is already dark and the shadow is enough;
  // over footage each line gets a hard stroke (RunningCaption) and sits on a feathered base-colour
  // band that hugs it, so the text colour AND the accent word hold 4.5:1 on the brightest pixel
  // behind them. The factor ramps across a scene's own transition, so nothing pops at a scene edge.
  const ramp = shape.transition.frames;
  const cover = fixedDuring.reduce(
    (m, r) => Math.max(m, Math.min(1, Math.max(0, Math.min(absolute - r.from, r.to - absolute) / ramp))),
    0,
  );
  const onFootage = 1 - cover;
  // The band hugs the line, so the wrapper shrinks to the text and centres in the caption box.
  const hug: React.CSSProperties = {position: 'relative', width: 'fit-content', maxWidth: '100%', margin: '0 auto'};

  return (
    <>
      {cues.map((cue) => {
        // Skipped entirely, not just hidden: screenshare and other silenced
        // ranges have no head to caption over, tracked or fixed.
        // Frame-exact: nothing draws while the current frame is inside a
        // silenced range, including a cue that started just before it.
        if (silence.some((r) => absolute >= r.from && absolute <= r.to)) {
          return null;
        }
        const tracked =
          cue.from < trackedUntil &&
          !fixedDuring.some((r) => cue.from >= r.from && cue.from <= r.to);
        const body = (
          <div style={hug}>
            {onFootage > 0 ? <Band size={size} tokens={cue.tokens.length} strength={onFootage} /> : null}
            <div style={{position: 'relative'}}>
              <RunningCaption
                tokens={cue.tokens}
                pairing={pairing}
                fontSize={size}
                accent={accent}
                onFootage={onFootage}
              />
            </div>
          </div>
        );

        return (
          <Sequence
            key={cue.from}
            from={cue.from}
            durationInFrames={Math.max(1, cue.to - cue.from)}
            layout="none"
          >
            {tracked ? (
              <div
                style={{
                  position: 'absolute',
                  left: `${projected.cx * 100}%`,
                  // Above the head normally. When the upper frame is taken by
                  // a hero word, drop below the chin instead of fighting it.
                  top: topBusy
                    ? `${(projected.chin + 0.055) * 100}%`
                    : `${(projected.top - 0.055) * 100}%`,
                  transform: topBusy
                    ? 'translate(-50%, 0)'
                    : 'translate(-50%, -100%)',
                  width: width * 0.62,
                  textShadow: shadow,
                }}
              >
                {body}
              </div>
            ) : (
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: `${y * 100}%`,
                  width: width * L.caption.width,
                  transform: 'translate(-50%, -50%)',
                  textShadow: shadow,
                }}
              >
                {body}
              </div>
            )}
          </Sequence>
        );
      })}
    </>
  );
};
