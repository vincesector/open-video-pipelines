// Maquina -- monospace typewriter on a terminal plate, per-character. See
// caption-styles.md #7. Automation and software content.
//
// "Plate pre-measured to the phrase's final size, appears complete at phrase
// start" is achieved without any measurement API: the FULL phrase text is
// always in the DOM from frame 1 (real monospace glyphs, not a placeholder),
// just coloured transparent for characters not yet "typed" -- so the plate's
// box never resizes mid-phrase, by construction, and the caret can use `ch`
// units (exact character-width steps in a monospace font) instead of manual
// pixel math.
import React from 'react';
import {interpolate} from 'remotion';
import {loadFont} from '@remotion/google-fonts/JetBrainsMono';
import type {CaptionStyleProps, Phrase} from './types';
import {useActivePhrase} from './shared/useActivePhrase';
import {accentOrFallback} from './shared/luminance';
import {msToFrames, msToFramesUnfloored} from './shared/style';

const jetbrains = loadFont('normal', {weights: ['700'], subsets: ['latin']});

const FONT_SIZE_H = 0.028; // 54px @ 1920
const MAX_WIDTH_W = 907 / 1080;
const PLACE_Y_H = 0.7;
const CHAR_BUDGET = 40;
const TYPING_CAP_MS = 260;
const BLINK_PERIOD_MS = 530;
const BLINK_SILENCE_THRESHOLD_MS = 400;

/** Characters type instantly, evenly spaced across min(word duration, 260ms)
 * per word, quantised to frames -- never a proportional-font fade, never
 * lagging the voice. Returns total typed length across the whole phrase's
 * flattened "word word word" string (space included) and the frame typing
 * finishes. */
const typingState = (phrase: Phrase, frame: number, fps: number): {typed: number; doneFrame: number} => {
  let offset = 0;
  let typed = 0;
  let doneFrame = phrase.startFrame;
  for (let i = 0; i < phrase.words.length; i++) {
    const w = phrase.words[i];
    const lower = w.text.toLowerCase();
    if (i > 0) offset += 1; // the space joining this word to the previous one
    const windowFrames = Math.max(1, Math.min(w.endFrame - w.startFrame, msToFramesUnfloored(TYPING_CAP_MS, fps)));
    doneFrame = w.startFrame + windowFrames;
    if (frame < w.startFrame) {
      break;
    } else if (frame >= doneFrame) {
      offset += lower.length;
      typed = offset;
    } else {
      const t = (frame - w.startFrame) / windowFrames;
      typed = offset + Math.floor(t * lower.length);
      break;
    }
  }
  return {typed, doneFrame};
};

export const Maquina: React.FC<CaptionStyleProps> = ({captions, accent, fps, width, height}) => {
  const {frame, active} = useActivePhrase(captions, CHAR_BUDGET, fps);
  if (!active) return null;
  const {phrase, sequenceFrom} = active;

  const fullText = phrase.words.map((w) => w.text.toLowerCase()).join(' ');
  const {typed, doneFrame} = typingState(phrase, frame, fps);

  const plateOpacity = interpolate(frame, [sequenceFrom, sequenceFrom + msToFrames(100, fps)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const silenceMs = frame >= doneFrame ? ((frame - doneFrame) / fps) * 1000 : 0;
  const blinkPeriodFrames = msToFrames(BLINK_PERIOD_MS, fps);
  const blinkOn = (frame % blinkPeriodFrames) < blinkPeriodFrames / 2;
  const caretVisible = silenceMs <= BLINK_SILENCE_THRESHOLD_MS ? true : blinkOn;

  const accentColor = accentOrFallback(accent, 0.2, '#3DDC84');
  const fontSize = height * FONT_SIZE_H;
  const PROMPT = '> ';

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        top: height * PLACE_Y_H,
        transform: 'translate(-50%, -50%)',
        opacity: plateOpacity,
        maxWidth: width * MAX_WIDTH_W,
        backgroundColor: 'rgba(12,12,12,0.78)',
        borderRadius: 10,
        padding: `${height * (32 / 1920)}px ${height * (40 / 1920)}px`,
      }}
    >
      <div
        style={{
          position: 'relative',
          display: 'inline-block',
          whiteSpace: 'pre-wrap',
          fontFamily: jetbrains.fontFamily,
          fontWeight: 700,
          fontSize,
          lineHeight: 1.3,
          letterSpacing: 0,
          textTransform: 'lowercase',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <span style={{color: accentColor}}>{PROMPT}</span>
        {fullText.split('').map((ch, i) => (
          <span key={i} style={{color: i < typed ? '#E8E8E8' : 'transparent'}}>
            {ch}
          </span>
        ))}
        <span
          style={{
            position: 'absolute',
            left: `${(PROMPT.length + typed).toFixed(2)}ch`,
            top: 0,
            width: '0.55ch',
            height: '1.05em',
            backgroundColor: caretVisible ? accentColor : 'transparent',
          }}
        />
      </div>
    </div>
  );
};
