// Impacto -- hook slam, one to three huge words. See caption-styles.md #2.
//
// Groups are NOT the shared char-budget chunker: "Group = consecutive words
// merged until the group spans >= 900ms" is a duration rule, layered on top
// of the same silence/sentence breaks every style respects (a real silence
// or a sentence end always closes a group, short or not -- that's what
// enforces "one push per beat" instead of one giant group per phrase).
import React, {useMemo} from 'react';
import {Easing, interpolate, useCurrentFrame} from 'remotion';
import {fitText} from '@remotion/layout-utils';
import {loadFont} from '@remotion/google-fonts/Anton';
import type {Caption as EditCaption} from '../editSchema';
import type {CaptionStyleProps, Phrase} from './types';
import {resolvePhraseWindows, activeWindowIndex} from './shared/window';
import {accentOrFallback} from './shared/luminance';
import {msToFrames, msToFramesUnfloored} from './shared/style';

const anton = loadFont('normal', {weights: ['400'], subsets: ['latin']});

const TARGET_SIZE_H = 0.075; // 144px @ 1920
const FLOOR_SIZE_H = 0.058; // auto-fit floor, computed once per group, never animated
const MAX_WIDTH_W = 929 / 1080;
// Spec also has a centred y=0.45 placement gated behind `faceSafe: false` for
// faceless footage. edit.json/editSchema.ts carries no such flag today and
// wiring one wasn't part of this task, so this build always uses the
// face-safe lower-third placement below. Flagging rather than inventing a
// schema field silently.
const PLACE_Y_H = 0.72;
const CHAR_CEIL = 20; // 10 chars/line x 2 lines -- safety ceiling so a duration-merged group never overflows the layout
const SENTENCE_END = /[.?!]$/;

const groupForImpacto = (captions: EditCaption[], fps: number): Phrase[] => {
  const silenceGapFrames = msToFramesUnfloored(500, fps);
  const minSpanFrames = msToFramesUnfloored(900, fps);
  const groups: Phrase[] = [];
  let bucket: EditCaption[] = [];
  let chars = 0;

  const flush = () => {
    if (bucket.length === 0) return;
    groups.push({
      words: bucket.map((c) => ({text: c.word, startFrame: c.start, endFrame: c.end})),
      startFrame: bucket[0].start,
      endFrame: bucket[bucket.length - 1].end,
    });
    bucket = [];
    chars = 0;
  };

  captions.forEach((word, i) => {
    const prev = captions[i - 1];
    const gapBreak = prev ? word.start - prev.end >= silenceGapFrames : false;
    const sentenceBreak = prev ? SENTENCE_END.test(prev.word) : false;
    const wouldOverflow = chars > 0 && chars + word.word.length + 1 > CHAR_CEIL;
    if (bucket.length > 0 && (gapBreak || sentenceBreak || wouldOverflow)) flush();
    bucket.push(word);
    chars += word.word.length + (chars > 0 ? 1 : 0);
    const span = word.end - bucket[0].start;
    if (span >= minSpanFrames) flush(); // group reached its enforced minimum span -- close it here, this is what makes "one push per beat" hold
  });
  flush();

  return groups;
};

/** Longest whisper duration wins; first occurrence breaks ties (stable, so
 * re-rendering the same edit.json never flips the pick). */
const pickPowerWordIndex = (phrase: Phrase): number => {
  let best = 0;
  let bestDur = -1;
  phrase.words.forEach((w, i) => {
    const dur = w.endFrame - w.startFrame;
    if (dur > bestDur) {
      bestDur = dur;
      best = i;
    }
  });
  return best;
};

export const Impacto: React.FC<CaptionStyleProps> = ({captions, accent, fps, width, height}) => {
  const frame = useCurrentFrame();
  // captions is already whisper-overlap-clamped once, centrally, by
  // CaptionsLayer -- no need to redo it here.
  const groups = useMemo(() => groupForImpacto(captions, fps), [captions, fps]);
  const windows = useMemo(() => resolvePhraseWindows(groups, fps), [groups, fps]);
  const index = activeWindowIndex(windows, frame);
  if (index === -1) return null;
  const {phrase} = windows[index];

  const scaleFrames = msToFrames(160, fps);
  const opacityFrames = msToFrames(70, fps);
  const scale = interpolate(frame, [phrase.startFrame, phrase.startFrame + scaleFrames], [1.14, 1.0], {
    // Remotion's Easing class has no named `quint` (only quad/cubic are
    // named; quint is poly(5) -- same curve, spelled the way this library
    // exposes it).
    easing: Easing.out(Easing.poly(5)),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const opacity = interpolate(frame, [phrase.startFrame, phrase.startFrame + opacityFrames], [0, 1], {
    easing: Easing.linear,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const allWhite = accentOrFallback(accent, 0.25, '#FFFFFF') === '#FFFFFF';
  const powerIndex = pickPowerWordIndex(phrase);
  const text = phrase.words.map((w) => w.text).join(' ').toUpperCase();
  const rows = text.length > 10 && text.includes(' ') ? splitTwoRows(text) : [text];

  const byWidth = fitText({
    text: rows.reduce((a, b) => (a.length >= b.length ? a : b)),
    withinWidth: width * MAX_WIDTH_W,
    fontFamily: anton.fontFamily,
    fontWeight: 400,
    letterSpacing: '0.01em',
  }).fontSize;
  const fontSize = Math.max(height * FLOOR_SIZE_H, Math.min(height * TARGET_SIZE_H, byWidth));

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        top: height * PLACE_Y_H,
        transform: `translate(-50%, -50%) scale(${scale})`,
        transformOrigin: 'center',
        opacity,
        width: width * MAX_WIDTH_W,
        textAlign: 'center',
        fontFamily: anton.fontFamily,
        fontWeight: 400,
        fontSize,
        lineHeight: 1.02,
        letterSpacing: '0.01em',
        textTransform: 'uppercase',
        color: '#FFFFFF',
        textShadow: '0 6px 32px rgba(0,0,0,0.60)',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {phrase.words.map((w, i) => (
        <React.Fragment key={i}>
          <span style={{color: !allWhite && i === powerIndex ? accent : '#FFFFFF'}}>{w.text.toUpperCase()}</span>
          {i < phrase.words.length - 1 ? ' ' : ''}
        </React.Fragment>
      ))}
    </div>
  );
};

/** Balanced 2-row split for the auto-fit measurement pass only -- the actual
 * render above still flows as one wrapped block so word colouring stays
 * simple; this just gives fitText a representative "longest row" to measure. */
function splitTwoRows(text: string): string[] {
  const words = text.split(' ');
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
}
