// Recorte -- paper-cutout label pills with a fixed tilt. See
// caption-styles.md #4. His paper-collage brand language: default for
// @before.yousign explainers and VO over b-roll.
//
// "Max 2 pills at once" reads as a brief overlap, not a steady two-up
// layout: the outgoing pill lingers for the incoming pill's entrance
// (110ms scale/opacity-in + 70ms stagger = 180ms), then is hard-cut away,
// same as every other style's default hard cut between phrases.
//
// Tilt is the one thing in this whole catalogue that must NEVER be
// per-frame: computed once from the phrase's ordinal index with the spec's
// seeded formula, stored as a plain number, never touched by interpolate.
import React, {useMemo} from 'react';
import {Easing, interpolate, useCurrentFrame} from 'remotion';
import {loadFont} from '@remotion/google-fonts/Poppins';
import type {CaptionStyleProps, Phrase} from './types';
import {chunkPhrases} from './shared/phrases';
import {resolvePhraseWindows, activeWindowIndex, type PhraseWindow} from './shared/window';
import {msToFrames, msToFramesUnfloored} from './shared/style';

const poppins = loadFont('normal', {weights: ['600'], subsets: ['latin']});

const FONT_SIZE_H = 0.032; // 61px @ 1920
const MAX_WIDTH_W = 842 / 1080;
const PLACE_Y_H = 0.71;
const CHAR_BUDGET = 18;
const GAP_H = 27 / 1920;
const OVERLAP_MS = 180; // 110ms pill entrance + 70ms stagger: the window where the outgoing pill is still visible
const FADE_SILENCE_MS = 800; // recorte's own silence threshold (spec-distinct from the 500ms default chunk-break gap)

/** Seeded, deterministic, computed once from ordinal phrase index. Never fed
 * to interpolate -- a re-randomised or wiggling tilt is the spec's named
 * failure mode for this style. */
const tiltDegrees = (phraseIndex: number): number => ((phraseIndex * 2654435761) % 5) - 2;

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

const Pill: React.FC<{
  win: PhraseWindow;
  index: number;
  frame: number;
  accent: string;
  entranceDelayFrames: number;
  fps: number;
  fontSize: number;
  offsetY: number;
  fadeOut?: boolean;
  fadeOutStartFrame?: number;
}> = ({win, index, frame, accent, entranceDelayFrames, fps, fontSize, offsetY, fadeOut, fadeOutStartFrame}) => {
  const {phrase} = win;
  const enterFrames = msToFrames(110, fps);
  const localFrame = frame - entranceDelayFrames;
  const entrance = interpolate(localFrame, [phrase.startFrame, phrase.startFrame + enterFrames], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const exitFadeFrames = msToFrames(120, fps);
  const exit =
    fadeOut && fadeOutStartFrame !== undefined
      ? interpolate(frame, [fadeOutStartFrame, fadeOutStartFrame + exitFadeFrames], [1, 0], {
          easing: Easing.linear,
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 1;

  const opacity = entrance * exit;
  const scale = 0.94 + 0.06 * entrance;
  const tilt = tiltDegrees(index);
  const powerIndex = pickPowerWordIndex(phrase);
  const text = phrase.words.map((w) => w.text).join(' '); // sentence case as spoken -- no case transform

  const barFrom = phrase.startFrame;
  const barFrames = msToFrames(120, fps);
  const barScaleX = interpolate(frame, [barFrom, barFrom + barFrames], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        top: `calc(50% + ${offsetY}px)`,
        transform: `translate(-50%, -50%) rotate(${tilt}deg) scale(${scale})`,
        transformOrigin: 'center',
        opacity,
        backgroundColor: '#FAFAF7',
        color: '#111111',
        borderRadius: 10,
        border: '1px solid rgba(0,0,0,0.08)',
        boxShadow: '0 3px 0 rgba(0,0,0,0.18)',
        padding: '0.28em 0.50em',
        whiteSpace: 'nowrap',
        fontFamily: poppins.fontFamily,
        fontWeight: 600,
        fontSize,
        lineHeight: 1,
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {phrase.words.map((w, i) => (
        <span key={i} style={{position: 'relative', display: 'inline-block', marginRight: i < phrase.words.length - 1 ? '0.28em' : 0}}>
          {w.text}
          {i === powerIndex ? (
            <span
              style={{
                position: 'absolute',
                left: 0,
                bottom: -4,
                height: 6,
                width: '100%',
                backgroundColor: accent,
                transform: `scaleX(${barScaleX})`,
                transformOrigin: 'left',
              }}
            />
          ) : null}
        </span>
      ))}
      {/* keep the un-rendered full text reachable for future diffing/debug without changing layout */}
      <span style={{display: 'none'}}>{text}</span>
    </div>
  );
};

export const Recorte: React.FC<CaptionStyleProps> = ({captions, accent, fps, width, height}) => {
  const frame = useCurrentFrame();
  // captions is already whisper-overlap-clamped once, centrally, by
  // CaptionsLayer -- no need to redo it here.
  const phrases = useMemo(() => chunkPhrases(captions, CHAR_BUDGET, fps), [captions, fps]);
  const windows = useMemo(() => resolvePhraseWindows(phrases, fps), [phrases, fps]);
  const index = activeWindowIndex(windows, frame);
  if (index === -1) return null;

  const overlapFrames = msToFrames(OVERLAP_MS, fps);
  const silenceFrames = msToFramesUnfloored(FADE_SILENCE_MS, fps);
  const primary = windows[index];
  const prev = index > 0 ? windows[index - 1] : null;
  const gapToPrimary = prev ? primary.phrase.startFrame - prev.phrase.endFrame : Infinity;
  const showPrev = prev !== null && gapToPrimary < silenceFrames && frame < primary.sequenceFrom + overlapFrames;

  const fontSize = height * FONT_SIZE_H;
  const stackOffset = fontSize * 1.9 + height * GAP_H; // approximate pill height (line + padding) plus the 27px gap

  return (
    <div style={{position: 'absolute', inset: 0, width: '100%', height: '100%'}}>
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: height * PLACE_Y_H,
          transform: 'translateX(-50%)',
          width: width * MAX_WIDTH_W,
          textAlign: 'center',
        }}
      >
        {showPrev && prev ? (
          <Pill
            win={prev}
            index={index - 1}
            frame={frame}
            accent={accent}
            entranceDelayFrames={0}
            fps={fps}
            fontSize={fontSize}
            offsetY={-stackOffset}
            fadeOut
            fadeOutStartFrame={primary.sequenceFrom}
          />
        ) : null}
        <Pill
          win={primary}
          index={index}
          frame={frame}
          accent={accent}
          entranceDelayFrames={prev && showPrev ? msToFrames(70, fps) : 0}
          fps={fps}
          fontSize={fontSize}
          offsetY={0}
        />
      </div>
    </div>
  );
};
