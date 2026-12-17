// Contorno -- hollow outlined text, the spoken word fills solid then drains
// back. See caption-styles.md #9. Editorial flex.
//
// Two EXACTLY stacked layers, both driven off the same words/box so their
// line-wrapping matches by construction (same text, same font, same width):
// an "under" layer that is always a static white outline (never animated
// beyond the phrase-level fade), and an "over" layer of solid accent fill
// whose per-word opacity is what actually animates. No scale anywhere --
// scaling stroked text shimmers, per the spec's own failure note.
import React from 'react';
import {Easing, interpolate} from 'remotion';
import {loadFont} from '@remotion/google-fonts/ArchivoBlack';
import type {CaptionStyleProps} from './types';
import {useActivePhrase} from './shared/useActivePhrase';
import {accentOrFallback} from './shared/luminance';
import {DUAL_SHADOW, msToFrames} from './shared/style';

const archivoBlack = loadFont('normal', {weights: ['400'], subsets: ['latin']});

const FONT_SIZE_H = 0.048; // 92px @ 1920
const MAX_WIDTH_W = 886 / 1080;
const PLACE_Y_H = 0.68;
const CHAR_BUDGET = 22;

export const Contorno: React.FC<CaptionStyleProps> = ({captions, accent, fps, width, height}) => {
  const {frame, active} = useActivePhrase(captions, CHAR_BUDGET, fps);
  if (!active) return null;
  const {phrase} = active;

  const phraseFrames = msToFrames(140, fps);
  const phraseOpacity = interpolate(frame, [phrase.startFrame, phrase.startFrame + phraseFrames], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const phraseY = interpolate(frame, [phrase.startFrame, phrase.startFrame + phraseFrames], [10, 0], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const fillColor = accentOrFallback(accent, 0.25, '#FFFFFF');
  const fillInFrames = msToFrames(90, fps);
  const fillOutDelayFrames = msToFrames(80, fps);
  const fillOutFrames = msToFrames(200, fps);
  const fontSize = height * FONT_SIZE_H;

  const textBox: React.CSSProperties = {
    width: width * MAX_WIDTH_W,
    textAlign: 'center',
    fontFamily: archivoBlack.fontFamily,
    fontWeight: 400,
    fontSize,
    lineHeight: 1.1,
    letterSpacing: '0.015em',
    textTransform: 'uppercase',
    fontVariantNumeric: 'tabular-nums',
  };

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        top: height * PLACE_Y_H,
        transform: `translate(-50%, -50%) translateY(${phraseY}px)`,
        opacity: phraseOpacity,
      }}
    >
      <div style={{position: 'relative', ...textBox}}>
        {/* Under: static white outline, identical metrics to the over layer below. */}
        <div style={{...textBox, color: 'transparent', WebkitTextStroke: '3px #FFFFFF', textShadow: DUAL_SHADOW}}>
          {phrase.words.map((w) => w.text.toUpperCase()).join(' ')}
        </div>
        {/* Over: solid accent fill, per-word opacity only -- no stroke, no scale. */}
        <div style={{...textBox, position: 'absolute', inset: 0, color: fillColor}}>
          {phrase.words.map((word, i) => {
            const fillIn = interpolate(frame, [word.startFrame, word.startFrame + fillInFrames], [0, 1], {
              easing: Easing.out(Easing.quad),
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            });
            const fillOutStart = word.endFrame + fillOutDelayFrames;
            const fillOut = interpolate(frame, [fillOutStart, fillOutStart + fillOutFrames], [1, 0], {
              easing: Easing.linear,
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            });
            return (
              <span key={i} style={{opacity: Math.min(fillIn, fillOut)}}>
                {word.text.toUpperCase()}
                {i < phrase.words.length - 1 ? ' ' : ''}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
};
