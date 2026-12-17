// Shared shapes for every caption style. One file per style in this
// directory, registered in index.ts -- see caption-styles.md (the spec) for
// why each style looks the way it does.
import type React from 'react';
import type {Caption as EditCaption} from '../editSchema';

/** A single word, timed in ABSOLUTE composition frames (already clamped for
 * whisper overlap -- see shared/phrases.ts). Styles never see relative/local
 * frame numbers; one frame space for the whole track avoids the
 * Sequence-shift bugs that come from mixing the two. */
export type ChunkWord = {text: string; startFrame: number; endFrame: number};

/** A chunk produced by phrase-chunking (silence gap, sentence punctuation, or
 * a style's char budget -- whichever comes first). startFrame/endFrame are
 * the first word's start and the last word's end, both absolute. */
export type Phrase = {words: ChunkWord[]; startFrame: number; endFrame: number};

/** Every style gets the raw (whisper-overlap-clamped) word list, not a
 * pre-chunked phrase list -- chunking rules diverge per style (impacto's
 * 900ms duration groups, recorte's two-pill pairing, pilha's push-merge are
 * each their own thing, layered on top of the shared silence/punctuation/
 * char-budget chunker in shared/phrases.ts). Keeping chunking inside each
 * style file also means you can open one file and see its whole behaviour,
 * not chase it through a central dispatcher. */
export type CaptionStyleProps = {
  captions: EditCaption[];
  accent: string;
  fps: number;
  width: number;
  height: number;
};

export type CaptionStyleMeta = {
  /** Portuguese display name exactly as the spec gives it -- sussurro stays
   * lowercase on purpose, do not title-case it in a picker. */
  name: string;
  /** Phrase-chunking char budget for this style (spec's "Type" line). */
  charBudget: number;
  /** impacto only: false enables the centred faceless placement. Absent (or
   * true) means the default lower-third placement, safe over a face. */
  faceSafe?: boolean;
};

export type CaptionStyleEntry = {
  id: string;
  component: React.FC<CaptionStyleProps>;
  defaultFont: string;
  meta: CaptionStyleMeta;
};
