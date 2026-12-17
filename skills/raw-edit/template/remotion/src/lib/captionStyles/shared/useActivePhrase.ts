// The boilerplate most styles need: chunk with a plain char budget, then
// figure out which window (if any) is on screen this frame. impacto,
// recorte and pilha build their own phrase lists (duration-based grouping /
// pill-pairing / push-merging) and call resolvePhraseWindows directly
// instead of this hook.
import {useMemo} from 'react';
import {useCurrentFrame} from 'remotion';
import type {Caption as EditCaption} from '../../editSchema';
import {chunkPhrases} from './phrases';
import {resolvePhraseWindows, activeWindowIndex, type PhraseWindow} from './window';

export const useActivePhrase = (
  captions: EditCaption[],
  charBudget: number,
  fps: number,
): {frame: number; windows: PhraseWindow[]; index: number; active: PhraseWindow | null} => {
  const frame = useCurrentFrame();
  const phrases = useMemo(() => chunkPhrases(captions, charBudget, fps), [captions, charBudget, fps]);
  const windows = useMemo(() => resolvePhraseWindows(phrases, fps), [phrases, fps]);
  const index = activeWindowIndex(windows, frame);
  return {frame, windows, index, active: index === -1 ? null : windows[index]};
};
