// Phrase chunking, shared by every style (global doctrine): break at a
// silence gap >= 500ms, at `. ? !`, or at the style's char budget, whichever
// comes first. Plus the whisper-hygiene clamp that has to run before any of
// that: word starts >= 30ms after the previous word ends, so overlapping
// whisper timestamps (a known artifact, see raw-edit's transcribe.py flags)
// never produce a negative or zero-length gap here.
import type {Caption as EditCaption} from '../../editSchema';
import type {ChunkWord, Phrase} from '../types';
import {msToFramesUnfloored} from './style';

const SENTENCE_END = /[.?!]$/;

export const clampOverlaps = (captions: EditCaption[], fps: number): EditCaption[] => {
  const minGap = msToFramesUnfloored(30, fps);
  let prevEnd = -Infinity;
  return captions.map((c) => {
    // Only push a word forward when it genuinely OVERLAPS the previous one
    // (starts before it ends). A word that merely touches the previous one
    // (zero gap, the normal case for contiguous whisper output) is not an
    // overlap and must not be nudged -- doing that unconditionally would add
    // a frame to every contiguous word in the transcript, not just the
    // flagged ones.
    const start = c.start < prevEnd ? prevEnd + minGap : c.start;
    const end = Math.max(c.end, start + 1);
    prevEnd = end;
    return {...c, start, end};
  });
};

export const chunkPhrases = (captions: EditCaption[], charBudget: number, fps: number): Phrase[] => {
  const silenceGapFrames = msToFramesUnfloored(500, fps);
  const phrases: Phrase[] = [];
  let current: EditCaption[] = [];
  let currentChars = 0;

  const flush = () => {
    if (current.length === 0) return;
    const words: ChunkWord[] = current.map((c) => ({text: c.word, startFrame: c.start, endFrame: c.end}));
    phrases.push({words, startFrame: current[0].start, endFrame: current[current.length - 1].end});
    current = [];
    currentChars = 0;
  };

  captions.forEach((word, i) => {
    const prev = captions[i - 1];
    const gapBreak = prev ? word.start - prev.end >= silenceGapFrames : false;
    const sentenceBreak = prev ? SENTENCE_END.test(prev.word) : false;
    const wouldOverflow = currentChars > 0 && currentChars + word.word.length + 1 > charBudget;
    if (current.length > 0 && (gapBreak || sentenceBreak || wouldOverflow)) flush();
    current.push(word);
    currentChars += word.word.length + (currentChars > 0 ? 1 : 0);
  });
  flush();

  return phrases;
};
