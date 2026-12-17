// Batida -- workhorse karaoke pop. See caption-styles.md #1.
//
// Anti-twitch contract: the whole phrase is laid out once (flex-wrap, fixed
// width box below), every word span exists in the DOM for the phrase's whole
// life, and only opacity/transform/color are animated per word. Nothing here
// ever changes font-size, letter-spacing or width, and words are never
// conditionally mounted -- that's the re-centre-is-the-twitch bug the spec
// calls out.
import React from 'react';
import {Easing, interpolate} from 'remotion';
import {loadFont} from '@remotion/google-fonts/Poppins';
import type {CaptionStyleProps} from './types';
import {useActivePhrase} from './shared/useActivePhrase';
import {accentOrFallback, mixColorLinear, relativeLuminance, withAlpha} from './shared/luminance';
import {DUAL_SHADOW, msToFrames} from './shared/style';

const poppins = loadFont('normal', {weights: ['800'], subsets: ['latin']});

const FONT_SIZE_H = 0.038; // 73px @ 1920
const MAX_WIDTH_W = 886 / 1080;
const PLACE_Y_H = 0.7;
const MIN_WORD_MS = 160; // words shorter than this enter already white, scale pop only
const CHAR_BUDGET = 28; // phrase budget, per spec's Type line (16 chars/line x 2 lines with wrap headroom)

export const Batida: React.FC<CaptionStyleProps> = ({captions, accent, fps, width, height}) => {
  const {frame, active} = useActivePhrase(captions, CHAR_BUDGET, fps);
  if (!active) return null;
  const {phrase} = active;

  const enterFrames = msToFrames(80, fps);
  const scaleFrames = msToFrames(150, fps);
  const crossfadeFrames = msToFrames(120, fps);
  const lowContrast = relativeLuminance(accent) < 0.3;
  const fontSize = height * FONT_SIZE_H;

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        top: height * PLACE_Y_H,
        transform: 'translate(-50%, -50%)',
        width: width * MAX_WIDTH_W,
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignItems: 'baseline',
        rowGap: fontSize * 0.15,
        columnGap: fontSize * 0.28,
        fontFamily: poppins.fontFamily,
        fontWeight: 800,
        fontSize,
        lineHeight: 1.15,
        letterSpacing: '0.01em',
        textTransform: 'uppercase',
        textAlign: 'center',
      }}
    >
      {phrase.words.map((word, i) => {
        const wordMs = ((word.endFrame - word.startFrame) / fps) * 1000;
        const tooShort = wordMs < MIN_WORD_MS;

        const opacity = interpolate(frame, [word.startFrame, word.startFrame + enterFrames], [0, 1], {
          easing: Easing.linear,
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        const scale = interpolate(frame, [word.startFrame, word.startFrame + scaleFrames], [0.85, 1], {
          easing: Easing.out(Easing.back(1.7)),
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });

        // Active word enters in accent, crossfades to white 120ms after the
        // NEXT word starts (i.e. once this word is no longer the one being
        // spoken). Words under 160ms skip the accent entirely (scale pop
        // only). The last word of a phrase has no next word to hand off to
        // -- interpolate() rejects an infinite range, so it just holds accent
        // for the rest of the phrase instead (the phrase itself hard-cuts
        // away at the next phrase, which resolves it).
        const nextWord = phrase.words[i + 1];
        const crossfadeT = nextWord
          ? interpolate(frame, [nextWord.startFrame, nextWord.startFrame + crossfadeFrames], [0, 1], {
              easing: Easing.linear,
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            })
          : 0;
        const inAccentWindow =
          frame >= word.startFrame && !tooShort && (nextWord ? frame < nextWord.startFrame + crossfadeFrames : true);

        let color = '#FFFFFF';
        let glow = '';
        if (inAccentWindow && !lowContrast) {
          color = mixColorLinear(accent, '#FFFFFF', crossfadeT);
        } else if (inAccentWindow && lowContrast) {
          glow = `, 0 0 18px ${withAlpha(accentOrFallback(accent, 0.3, accent), 0.55 * (1 - crossfadeT))}`;
        }

        return (
          <span
            key={i}
            style={{
              display: 'inline-block',
              opacity,
              transform: `scale(${scale})`,
              transformOrigin: 'center',
              color,
              textShadow: DUAL_SHADOW + glow,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {word.text}
          </span>
        );
      })}
    </div>
  );
};
