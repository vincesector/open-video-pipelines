// Turns a chunked phrase list into on-screen display windows. A phrase's
// window normally runs until the next phrase's first word starts (a 1-frame
// hard cut, the default every style falls back to). When the gap to the next
// phrase is a real silence (>= 500ms), `fadeOutGap` tells the style it may
// fade out instead of holding to a hard cut -- narrador and sussurro read
// this, most styles ignore it and hard-cut regardless (also spec-correct:
// "Hard cut when speech is continuous" is the default everywhere).
import type {Phrase} from '../types';
import {msToFramesUnfloored} from './style';

export type PhraseWindow = {phrase: Phrase; sequenceFrom: number; durationInFrames: number; fadeOutGap: boolean};

const TAIL_HOLD_MS = 600; // holds the last phrase on screen after its last word; not itself a spec number, just long enough that a caption doesn't vanish the instant speech stops

export const resolvePhraseWindows = (phrases: Phrase[], fps: number): PhraseWindow[] => {
  const silenceGapFrames = msToFramesUnfloored(500, fps);
  const tailHoldFrames = msToFramesUnfloored(TAIL_HOLD_MS, fps);
  return phrases.map((phrase, i) => {
    const next = phrases[i + 1];
    if (!next) {
      return {
        phrase,
        sequenceFrom: phrase.startFrame,
        durationInFrames: Math.max(1, phrase.endFrame - phrase.startFrame + tailHoldFrames),
        fadeOutGap: true,
      };
    }
    const gap = next.startFrame - phrase.endFrame;
    return {
      phrase,
      sequenceFrom: phrase.startFrame,
      durationInFrames: Math.max(1, next.startFrame - phrase.startFrame),
      fadeOutGap: gap >= silenceGapFrames,
    };
  });
};

/** Index of the window active at `frame`, or -1 between phrases / before the
 * first / after the last. */
export const activeWindowIndex = (windows: PhraseWindow[], frame: number): number => {
  for (let i = 0; i < windows.length; i++) {
    const w = windows[i];
    if (frame >= w.sequenceFrom && frame < w.sequenceFrom + w.durationInFrames) return i;
  }
  return -1;
};
