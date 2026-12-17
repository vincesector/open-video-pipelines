import React from 'react';
import {useCurrentFrame} from 'remotion';
import {fontPairings, type FontPairingId} from './fontPairings';
import {captionCase, captionHighlight, captionLines, colors, rgba, shape} from './brand';
import {revealProgress} from './motionCurves';

export type Token = {w: string; e?: boolean};

type Props = {
  tokens: Token[];
  pairing?: FontPairingId;
  fontSize?: number;
  /**
   * Emphasis colour. Defaults to brand.json captions.highlight_color, else the brand accent. Pick a hue that contrasts with the set:
   * a warm accent over a warm room goes muddy.
   */
  accent?: string;
  /**
   * 0 to 1: how much of the footage treatment to draw (1 over footage, 0 over a full-screen scene).
   * It is a hard base-colour stroke round every glyph. The caption shadow alone leaves white text
   * near 3.8:1 and the accent word under 2:1 on a mid-tone shirt.
   */
  onFootage?: number;
};

/** Stroke width as a fraction of the font size. Painted under the fill, so half of it shows outside the glyph. */
const STROKE = 0.16;

/**
 * Running captions carrying the research pairing, with per-word emphasis.
 *
 * The research effects (Wiggle, Reveal, Arched) are two-line title cards built
 * for a 1080x1920 frame. Across 86 seconds of talking they are exhausting and
 * they cannot mark a single word inside a phrase. This keeps what transfers,
 * the font pairing, the reveal curve and the colour logic, and drops the
 * card layout.
 */
export const RunningCaption: React.FC<Props> = ({
  tokens,
  pairing = 'brand',
  fontSize = 62,
  accent = captionHighlight,
  onFootage = 0,
}) => {
  const frame = useCurrentFrame();
  const fonts = fontPairings[pairing];

  const renderToken = (token: Token, i: number) => {
    // 1.5-frame stagger. Fast enough to keep up with speech, slow enough
    // that the line does not arrive as one block.
    const t = revealProgress(frame, i * 1.5, 7);
    const emphasis = Boolean(token.e);
    return (
      <span
        key={`${token.w}-${i}`}
        style={{
          display: 'inline-block',
          opacity: t,
          transform: `translateY(${(1 - t) * 14}px)`,
          fontFamily: emphasis ? fonts.emphasisFamily : fonts.baseFamily,
          fontWeight: emphasis ? fonts.emphasisWeight : fonts.baseWeight,
          fontStyle: emphasis ? fonts.emphasisStyle : 'normal',
          color: emphasis ? accent : colors.text,
          // HARD RULE: an emphasis word changes face AND grows. A smaller bump reads as a
          // font swap rather than emphasis; shape.text.emphasis_scale is noticeable without
          // being a title card.
          // Baseline alignment on the row means it grows upward and the line stays put.
          fontSize: emphasis ? fontSize * shape.text.emphasis_scale : fontSize,
          letterSpacing: emphasis ? 0 : -0.5,
          textTransform: captionCase(undefined),
          WebkitTextStroke: onFootage > 0 ? `${(fontSize * STROKE).toFixed(2)}px ${rgba(colors.base, onFootage)}` : undefined,
          paintOrder: 'stroke fill',
          strokeLinejoin: 'round',
        }}
      >
        {token.w}
      </span>
    );
  };
  // brand.json captions.max_words_per_line: one row per line. The stagger index stays global.
  const lines = captionLines(tokens.map((token, i) => ({token, i})));
  const row = (items: {token: Token; i: number}[], key?: number) => (
    <div
      key={key}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignItems: 'baseline',
        gap: `0 ${fontSize * 0.26}px`,
        width: '100%',
      }}
    >
      {items.map(({token, i}) => renderToken(token, i))}
    </div>
  );
  return lines.length === 1 ? row(lines[0]) : <div>{lines.map((l, k) => row(l, k))}</div>;
};
