// sussurro -- forced lowercase, soft-focus per-word reveal. See
// caption-styles.md #6. Display name stays lowercase on purpose, this is
// not a typo.
//
// Ignores accent entirely by design (do not "fix" this -- see the spec's
// global doctrine and this style's own Colour line). The optional
// `highContrast` lift (fill 88%->100%, shadow 0.45->0.60) has no picker/
// edit.json field to trigger it yet, so it isn't wired here; flagging
// rather than inventing schema.
import React from 'react';
import {Easing, interpolate} from 'remotion';
import {loadFont} from '@remotion/google-fonts/Poppins';
import type {CaptionStyleProps} from './types';
import {useActivePhrase} from './shared/useActivePhrase';
import {msToFrames} from './shared/style';

const poppins = loadFont('normal', {weights: ['500'], subsets: ['latin']});

const FONT_SIZE_H = 0.03; // 58px @ 1920
const MAX_WIDTH_W = 842 / 1080;
const PLACE_Y_H = 0.68;
const CHAR_BUDGET = 34;
const HOLD_OPACITY = 0.88;

/** Force lowercase, strip commas and terminal periods, keep `?`/`!`, keep
 * pt-BR diacritics (no accent-folding -- diacritics are untouched by
 * .toLowerCase() and nothing here strips them). */
const sussurroCase = (word: string): string => word.toLowerCase().replace(/,/g, '').replace(/\.+$/, '');

export const Sussurro: React.FC<CaptionStyleProps> = ({captions, fps, width, height}) => {
  const {frame, active} = useActivePhrase(captions, CHAR_BUDGET, fps);
  if (!active) return null;
  const {phrase, sequenceFrom, durationInFrames, fadeOutGap} = active;

  const enterOpacityFrames = msToFrames(140, fps);
  const enterMotionFrames = msToFrames(180, fps);
  const exitFadeFrames = msToFrames(120, fps);
  const exitStart = sequenceFrom + durationInFrames - exitFadeFrames;
  const exitFade = fadeOutGap
    ? interpolate(frame, [exitStart, sequenceFrom + durationInFrames], [1, 0], {
        easing: Easing.linear,
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 1;

  const fontSize = height * FONT_SIZE_H;

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        top: height * PLACE_Y_H,
        transform: 'translate(-50%, -50%)',
        width: width * MAX_WIDTH_W,
        opacity: exitFade,
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignItems: 'baseline',
        rowGap: fontSize * 0.15,
        columnGap: fontSize * 0.24,
        fontFamily: poppins.fontFamily,
        fontWeight: 500,
        fontSize,
        lineHeight: 1.3,
        letterSpacing: '0.02em',
        textAlign: 'center',
      }}
    >
      {phrase.words.map((word, i) => {
        const wordOpacity = interpolate(frame, [word.startFrame, word.startFrame + enterOpacityFrames], [0, HOLD_OPACITY], {
          easing: Easing.linear,
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        const motionT = interpolate(frame, [word.startFrame, word.startFrame + enterMotionFrames], [0, 1], {
          easing: Easing.out(Easing.quad),
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        const blur = 6 * (1 - motionT);
        const translateY = 6 * (1 - motionT);

        return (
          <span
            key={i}
            style={{
              display: 'inline-block',
              opacity: wordOpacity,
              filter: `blur(${blur}px)`,
              transform: `translateY(${translateY}px)`,
              color: '#FFFFFF',
              textShadow: '0 2px 16px rgba(0,0,0,0.45)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {sussurroCase(word.text)}
          </span>
        );
      })}
    </div>
  );
};
