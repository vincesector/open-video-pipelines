// Pilha -- accumulating stack, older lines dim and rise. See
// caption-styles.md #5. Step-by-step arguments, lists.
//
// The 68px line grid is spec'd as an ABSOLUTE pixel value ("not a ratio, so
// the grid stays integer"), the one deliberate exception to every other
// style's height-relative sizing in this catalogue -- implemented literally,
// not scaled by height, per the spec's own reasoning (fractional pixel
// offsets across pushes is exactly the shimmer this rule exists to prevent).
//
// "Minimum 700ms between pushes; faster phrases merge" is handled by merging
// any chunked phrase into the previous one when it starts under 700ms after
// the previous push -- so a push here always means "phrase chunk", one push
// per accumulated line, never faster than the floor.
import React, {useMemo} from 'react';
import {Easing, interpolate, useCurrentFrame} from 'remotion';
import {loadFont} from '@remotion/google-fonts/Inter';
import type {CaptionStyleProps, Phrase} from './types';
import {chunkPhrases} from './shared/phrases';
import {accentOrFallback} from './shared/luminance';
import {DUAL_SHADOW, msToFrames, msToFramesUnfloored} from './shared/style';

const inter = loadFont('normal', {weights: ['600'], subsets: ['latin']});

const FONT_SIZE_H = 0.028; // 54px @ 1920
const MAX_WIDTH_W = 886 / 1080;
const BOTTOM_LINE_Y_H = 0.74;
const CHAR_BUDGET = 24;
const MIN_PUSH_MS = 700;
const GRID_PX = 68; // absolute, not height-relative -- see file header
const MAX_VISIBLE = 3;
const STEP_OPACITY = [1, 0.55, 0.3];

const mergeForPilha = (base: Phrase[], fps: number): Phrase[] => {
  const minGapFrames = msToFramesUnfloored(MIN_PUSH_MS, fps);
  const pushes: Phrase[] = [];
  base.forEach((p) => {
    const last = pushes[pushes.length - 1];
    if (last && p.startFrame - last.startFrame < minGapFrames) {
      last.words = [...last.words, ...p.words];
      last.endFrame = p.endFrame;
    } else {
      pushes.push({...p, words: [...p.words]});
    }
  });
  return pushes;
};

const longestWordIndex = (phrase: Phrase): number => {
  let best = 0;
  let bestLen = -1;
  phrase.words.forEach((w, i) => {
    if (w.text.length > bestLen) {
      bestLen = w.text.length;
      best = i;
    }
  });
  return best;
};

export const Pilha: React.FC<CaptionStyleProps> = ({captions, accent, fps, width, height}) => {
  const frame = useCurrentFrame();
  // captions is already whisper-overlap-clamped once, centrally, by
  // CaptionsLayer -- no need to redo it here.
  const base = useMemo(() => chunkPhrases(captions, CHAR_BUDGET, fps), [captions, fps]);
  const pushes = useMemo(() => mergeForPilha(base, fps), [base, fps]);

  // k = index of the most recent push that has already started.
  let k = -1;
  for (let i = 0; i < pushes.length; i++) {
    if (pushes[i].startFrame <= frame) k = i;
    else break;
  }
  if (k === -1) return null;

  const shiftFrames = msToFrames(180, fps);
  const enterFrames = msToFrames(160, fps);
  const pushFrame = pushes[k].startFrame;
  const white = accentOrFallback(accent, 0.3, '#FFFFFF') === '#FFFFFF';
  const fontSize = height * FONT_SIZE_H;

  const bottomLineCenterY = height * BOTTOM_LINE_Y_H;
  const lines = [];
  for (let p = k; p >= 0 && k - p < MAX_VISIBLE; p--) {
    const slot = k - p;
    const isNewest = p === k;
    const restY = -(slot * GRID_PX); // this slot's resting offset from the bottom line
    const priorY = -((slot + 1) * GRID_PX); // where it sat one slot down, before the latest push
    const targetOpacity = STEP_OPACITY[slot];
    const priorOpacity = STEP_OPACITY[slot + 1] ?? 0;

    let offsetY: number;
    let opacity: number;
    if (isNewest) {
      // Just became newest: enters from +20px below its resting slot.
      const t = interpolate(frame, [pushFrame, pushFrame + enterFrames], [0, 1], {
        easing: Easing.out(Easing.cubic),
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
      offsetY = restY + (1 - t) * 20;
      opacity = t * targetOpacity;
    } else {
      // Already on screen, being shifted up one slot by the latest push.
      const t = interpolate(frame, [pushFrame, pushFrame + shiftFrames], [0, 1], {
        easing: Easing.out(Easing.cubic),
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
      offsetY = priorY + (restY - priorY) * t;
      opacity = priorOpacity + (targetOpacity - priorOpacity) * t;
    }

    const phrase = pushes[p];
    const accentWordIndex = isNewest ? longestWordIndex(phrase) : -1;

    lines.push(
      <div
        key={p}
        style={{
          position: 'absolute',
          left: '50%',
          top: bottomLineCenterY + offsetY,
          transform: 'translate(-50%, -50%)',
          opacity,
          width: width * MAX_WIDTH_W,
          textAlign: 'center',
          fontFamily: inter.fontFamily,
          fontWeight: 600,
          fontSize,
          lineHeight: `${GRID_PX}px`,
          letterSpacing: '-0.01em',
          color: '#FFFFFF',
          textShadow: DUAL_SHADOW,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {phrase.words.map((w, i) => (
          <span key={i} style={{color: !white && i === accentWordIndex ? accent : '#FFFFFF'}}>
            {w.text}
            {i < phrase.words.length - 1 ? ' ' : ''}
          </span>
        ))}
      </div>,
    );
  }

  return <>{lines}</>;
};
