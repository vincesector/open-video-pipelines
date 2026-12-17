// Marcador -- solid accent pill jumps word to word. See caption-styles.md #3.
// Loud and salesy: numbers, promises, warnings.
//
// The pill is drawn as the active word's own span background/padding, not a
// separate overlay element positioned behind it -- every word span (active
// or not) carries the SAME padding and line-height at all times, so the pill
// appearing never changes anyone's box size (the anti-twitch contract: only
// opacity/transform/color move). "Fixed pill height 1.18em regardless of
// glyphs" falls out of that for free.
//
// Words under 180ms merge into a shared pill so a fast run of short words
// doesn't strobe: consecutive words are grouped until a group's last word is
// itself >= 180ms (or the phrase runs out), and the whole group lights up
// together.
import React, {useMemo} from 'react';
import {Easing, interpolate, useCurrentFrame} from 'remotion';
import {loadFont} from '@remotion/google-fonts/Montserrat';
import type {CaptionStyleProps, Phrase} from './types';
import {useActivePhrase} from './shared/useActivePhrase';
import {accentOrFallback} from './shared/luminance';
import {DUAL_SHADOW, msToFrames} from './shared/style';

const montserrat = loadFont('normal', {weights: ['800'], subsets: ['latin']});

const FONT_SIZE_H = 0.036; // 69px @ 1920
const MAX_WIDTH_W = 886 / 1080;
const PLACE_Y_H = 0.7;
const CHAR_BUDGET = 30;
const MERGE_MS = 180;

type PillGroup = {startFrame: number; endFrame: number; wordIndices: number[]};

const buildPillGroups = (phrase: Phrase, fps: number): PillGroup[] => {
  const mergeFrames = msToFrames(MERGE_MS, fps);
  const groups: PillGroup[] = [];
  let current: number[] = [];
  phrase.words.forEach((w, i) => {
    current.push(i);
    const dur = w.endFrame - w.startFrame;
    if (dur >= mergeFrames || i === phrase.words.length - 1) {
      groups.push({
        startFrame: phrase.words[current[0]].startFrame,
        endFrame: phrase.words[current[current.length - 1]].endFrame,
        wordIndices: current,
      });
      current = [];
    }
  });
  return groups;
};

export const Marcador: React.FC<CaptionStyleProps> = ({captions, accent, fps, width, height}) => {
  const {frame, active} = useActivePhrase(captions, CHAR_BUDGET, fps);
  if (!active) return null;
  const {phrase} = active;

  const groups = useMemo(() => buildPillGroups(phrase, fps), [phrase, fps]);
  const blockFrames = msToFrames(120, fps);
  const pillFrames = msToFrames(100, fps);
  const keepTextWhite = accentOrFallback(accent, 0.4, '#FFFFFF') === '#FFFFFF';

  const blockOpacity = interpolate(frame, [phrase.startFrame, phrase.startFrame + blockFrames], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const blockY = interpolate(frame, [phrase.startFrame, phrase.startFrame + blockFrames], [12, 0], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const fontSize = height * FONT_SIZE_H;

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        top: height * PLACE_Y_H,
        transform: `translate(-50%, -50%) translateY(${blockY}px)`,
        opacity: blockOpacity,
        width: width * MAX_WIDTH_W,
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignItems: 'center',
        rowGap: fontSize * 0.2,
        columnGap: fontSize * 0.22,
        fontFamily: montserrat.fontFamily,
        fontWeight: 800,
        fontSize,
        lineHeight: 1.3,
        textTransform: 'uppercase',
        textAlign: 'center',
      }}
    >
      {phrase.words.map((word, i) => {
        const group = groups.find((g) => g.wordIndices.includes(i));
        const isActive = group ? frame >= group.startFrame && frame < group.endFrame + pillFrames : false;
        const t = group
          ? interpolate(frame, [group.startFrame, group.startFrame + pillFrames], [0, 1], {
              easing: Easing.out(Easing.cubic),
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            })
          : 0;
        const pillT = isActive ? t : 0;
        const pillScale = 0.9 + 0.1 * pillT;
        const textColor = keepTextWhite ? '#FFFFFF' : mixWhiteToInk(pillT);

        return (
          <span
            key={i}
            style={{
              display: 'inline-block',
              padding: '0 0.28em',
              lineHeight: '1.18em',
              borderRadius: 12,
              color: textColor,
              backgroundColor: pillT > 0 ? withPillAlpha(accent, pillT) : 'transparent',
              boxShadow: pillT > 0 ? `0 3px 12px rgba(0,0,0,${0.35 * pillT})` : 'none',
              textShadow: pillT > 0 ? 'none' : DUAL_SHADOW,
              transform: `scale(${pillScale})`,
              transformOrigin: 'center',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {word.text.toUpperCase()}
          </span>
        );
      })}
    </div>
  );
};

// Text crossfades white -> #0A0A0A over the same 100ms as the pill scale-in.
function mixWhiteToInk(t: number): string {
  const from = 255;
  const to = 10; // #0A0A0A
  const v = Math.round(from + (to - from) * t);
  const hex = v.toString(16).padStart(2, '0');
  return `#${hex}${hex}${hex}`;
}

function withPillAlpha(hex: string, alpha: number): string {
  const m = hex.replace('#', '');
  const r = parseInt(m.substring(0, 2), 16) || 0;
  const g = parseInt(m.substring(2, 4), 16) || 0;
  const b = parseInt(m.substring(4, 6), 16) || 0;
  return `rgba(${r},${g},${b},${alpha})`;
}
