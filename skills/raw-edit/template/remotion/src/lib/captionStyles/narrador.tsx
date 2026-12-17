// Narrador -- quiet documentary lower-third, pure fades, zero pyrotechnics.
// See caption-styles.md #8. Ignores accent entirely (deliberate, do not fix).
//
// The whole phrase fades as ONE block -- no per-word reveal, no translation
// at all ("any movement kills the documentary read"). The shared 500ms
// silence threshold in shared/window.ts is exactly this style's own
// fade-vs-hard-cut boundary, so this is the one style that can use
// `fadeOutGap` completely as-is with no local override.
import React from 'react';
import {Easing, interpolate} from 'remotion';
import {loadFont} from '@remotion/google-fonts/Lora';
import type {CaptionStyleProps} from './types';
import {useActivePhrase} from './shared/useActivePhrase';
import {msToFrames} from './shared/style';

// Spec type is "Lora 500", normal style -- italic Instrument Serif is a
// separate pull-quote ALTERNATE per the font shortlist table, not this.
const lora = loadFont('normal', {weights: ['500'], subsets: ['latin']});

const FONT_SIZE_H = 0.026; // 50px @ 1920
const MAX_WIDTH_W = 799 / 1080;
const PLACE_Y_H = 0.76;
// Optional static scrim from the spec, off by default and with no
// edit.json/picker field to turn it on yet -- kept ready, not wired, rather
// than inventing schema.
const SHOW_SCRIM = false;

export const Narrador: React.FC<CaptionStyleProps> = ({captions, fps, width, height}) => {
  const {frame, active} = useActivePhrase(captions, 64, fps);
  if (!active) return null;
  const {phrase, fadeOutGap} = active;

  const enterFrames = msToFrames(240, fps);
  const enter = interpolate(frame, [phrase.startFrame, phrase.startFrame + enterFrames], [0, 1], {
    easing: Easing.out(Easing.quad),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const exitDelayFrames = msToFrames(150, fps);
  const exitFrames = msToFrames(180, fps);
  const exitStart = phrase.endFrame + exitDelayFrames;
  const exit = fadeOutGap
    ? interpolate(frame, [exitStart, exitStart + exitFrames], [1, 0], {
        easing: Easing.linear,
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 1;

  const opacity = Math.min(enter, exit) * 0.96;
  const text = phrase.words.map((w) => w.text).join(' '); // as spoken, with punctuation -- no case transform

  return (
    <>
      {SHOW_SCRIM ? (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: height * 0.66,
            bottom: height * 0.18,
            background: 'linear-gradient(to bottom, rgba(0,0,0,0), rgba(0,0,0,0.35))',
          }}
        />
      ) : null}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: height * PLACE_Y_H,
          transform: 'translate(-50%, -50%)',
          opacity,
          width: width * MAX_WIDTH_W,
          textAlign: 'center',
          fontFamily: lora.fontFamily,
          fontWeight: 500,
          fontSize: height * FONT_SIZE_H,
          lineHeight: 1.35,
          letterSpacing: '0.005em',
          color: '#F2F2F2',
          textShadow: '0 2px 14px rgba(0,0,0,0.50)',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {text}
      </div>
    </>
  );
};
