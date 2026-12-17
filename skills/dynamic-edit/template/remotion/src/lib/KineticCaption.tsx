// Kinetic captions for the cold open.
//
// What makes it work rather than just move:
//   1. Words ACCUMULATE. The phrase builds word by word and stays up until the
//      thought completes, then clears. It is not one card replacing another.
//   2. Two faces in one phrase: the caption face (brand.json fonts.caption; uppercase in the
//      house look, brand.json captions.case otherwise) for the connective words,
//      a display serif for the words that carry the meaning.
//   3. The newest word arrives dim and settles, so the eye is pulled to it.
//   4. Lines are ragged, not a rigid left edge.
//
// The emphasis face is the brand emphasis face (brand.json fonts.emphasis), the same one
// the burned-in captions use, so the cold open and the rest of the video read as one piece.
//
// This REPLACES the bottom caption for its window. Running both would caption
// the same sentence twice.
import React from 'react';
import {Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {brand, captionCase, captionFamily, captionHighlight, captionLines, colors, emphasisFamily as brandEmphasis, rgba, shape} from './brand';
import {resolveLayout} from './layouts';

export type KineticWord = {
  w: string;
  at: number;
  emphasis?: boolean;
  /** Basename in public/marks. Pops in behind the word, like a sticker. */
  logo?: string;
};

export type KineticGroup = {from: number; to: number; words: KineticWord[]};

type Props = {
  groups: KineticGroup[];
  side: 'left' | 'right';
  /** Column width in px. Match it to the canvas the reframe opens. */
  column?: number;
  regularFamily?: string;
  emphasisFamily?: string;
  emphasisWeight?: number;
  accent?: string;
};

const EASE = Easing.out(Easing.quad);
const IN_FRAMES = 7;
const SETTLE = 9;      // how long a word stays in its "just arrived" grey
const CLEAR = 8;       // fade out at the end of a group

// A fixed ragged indent per line index. Deterministic, so it is identical on
// every render, and small enough to read as hand-set rather than broken.
const INDENT = [0, 38, 14, 52, 26];

export const KineticCaption: React.FC<Props> = ({
  groups,
  side,
  column = 660,
  regularFamily = captionFamily,
  emphasisFamily = brandEmphasis,
  emphasisWeight = 400,
  accent = captionHighlight,
}) => {
  const frame = useCurrentFrame();
  const {width: fw, height: fh} = useVideoConfig();
  // Inside the brand's safe margin (brand.json layout.safe_margin_16x9, px at 1920 wide, scaled to the
  // frame), and never inside the layout's own reserve on that side (vertical keeps platform UI on the right).
  const inset = Math.max((brand.layout.safe_margin_16x9.x * fw) / 1920, resolveLayout(fw, fh).safe[side] * fw);
  const group = groups.find((g) => frame >= g.from && frame <= g.to + CLEAR);
  if (!group) return null;

  const out = interpolate(frame, [group.to, group.to + CLEAR], [1, 0], {
    easing: EASE,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const scrimIn = interpolate(frame, [group.from, group.from + IN_FRAMES], [0, 1], {
    easing: EASE,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const shown = group.words.filter((w) => frame >= w.at);
  const newest = shown.length ? shown[shown.length - 1] : undefined;

  const renderWord = (word: KineticWord, i: number) => {
    const p = interpolate(frame, [word.at, word.at + IN_FRAMES], [0, 1], {
      easing: EASE,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    if (p === 0) return null;
    const isNewest = newest === word && frame < word.at + SETTLE;
    const size = word.emphasis ? 112 : 78;
    return (
      <span
        key={`${word.w}-${i}`}
        style={{
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          marginLeft: i === 0 ? 0 : INDENT[i % INDENT.length] * 0.28,
          transform: `translateY(${interpolate(p, [0, 1], [14, 0]).toFixed(2)}px)`,
          opacity: p,
        }}
      >
        {word.logo ? (
          // Sits INLINE ahead of the word, not centred behind it. Behind was
          // the first attempt and it fails twice: an amber serif word on top of
          // an orange disc is barely legible, and at a readable disc size the
          // mark is mostly hidden by the word anyway.
          <Img
            src={staticFile(`marks/${word.logo}`)}
            style={{
              width: size * 0.92,
              height: size * 0.92,
              marginRight: size * 0.16,
              transform: `scale(${interpolate(frame, [word.at, word.at + 13], [0.3, 1], {easing: Easing.out(Easing.back(2.2)), extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}).toFixed(3)}) rotate(${interpolate(frame, [word.at, word.at + 13], [-26, 0], {easing: Easing.out(Easing.back(2.2)), extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}).toFixed(2)}deg)`,
              filter: shape.shadow.kinetic_mark,
            }}
          />
        ) : null}
        <span
          style={{
            position: 'relative',
            zIndex: 1,
            fontFamily: word.emphasis ? emphasisFamily : regularFamily,
            fontWeight: word.emphasis ? emphasisWeight : 700,
            fontStyle: word.emphasis ? 'italic' : 'normal',
            fontSize: size,
            lineHeight: 1.02,
            letterSpacing: word.emphasis ? '-0.01em' : '0.01em',
            textTransform: captionCase('uppercase'),
            color: word.emphasis ? accent : isNewest ? rgba(colors.text, shape.text.newest_word_alpha) : colors.text,
            transition: 'none',
            textShadow: shape.shadow.kinetic_text,
            WebkitFontSmoothing: 'antialiased',
          }}
        >
          {word.w}
        </span>
      </span>
    );
  };
  // brand.json captions.max_words_per_line: each line is its own row, still ragged.
  const lines = captionLines(group.words.map((word, i) => ({word, i})));
  const row = (items: {word: KineticWord; i: number}[], key?: number) => (
    <div key={key} style={{display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '0 18px', rowGap: 6}}>
      {items.map(({word, i}) => renderWord(word, i))}
    </div>
  );
  const body =
    lines.length === 1 ? (
      row(lines[0])
    ) : (
      <div style={{display: 'flex', flexDirection: 'column', rowGap: 6}}>{lines.map((l, k) => row(l, k))}</div>
    );

  return (
    <>
      {/* A warm accent over a warm background fights it, so the words that matter most
          would be the hardest to read. A soft directional scrim fixes it without reading
          as a box, and it fades out well before it reaches the subject. */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          opacity: out * scrimIn,
          background: `linear-gradient(to ${side === 'left' ? 'right' : 'left'}, ${shape.scrim.stops.map(([pos, a]) => `${rgba(colors.base, a)} ${pos}%`).join(', ')})`,
          pointerEvents: 'none',
        }}
      />
    <div
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        [side]: inset,
        width: column,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        opacity: out,
        pointerEvents: 'none',
      }}
    >
      {body}
    </div>
    </>
  );
};
