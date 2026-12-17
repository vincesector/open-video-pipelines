import React from 'react';
import {useCurrentFrame} from 'remotion';
import {revealIn, type RevealStyle} from './motion';
import {FONT_CAPTION} from './tokens';

export type Word = {text: string; start: number; end: number}; // seconds

/**
 * Word-by-word captions in the reference style: a phrase is held on screen and
 * each new word ghosts into it (blur 9px -> 0, opacity 0 -> 1, 6 frames) while
 * the block re-centres. Max two lines — three lines start covering the subject.
 *
 * Feed it raw whisper word timings; it does the chunking.
 */
export const WordCaption: React.FC<{
  words: Word[];
  fps: number;
  maxWords?: number;
  fontSize?: number;
  /** Pre-grouped lines. Pass beat.words so captions break where beats break —
   *  otherwise a caption straddles two beats and fights the graphic timing. */
  chunks?: Word[][];
  /** Captions default to the snappier blur reveal; headlines want 'tracking'. */
  reveal?: RevealStyle;
  /**
   * 'append'  — words appear only as they are spoken, the newest one ghosting
   *             in. This is what three of the four reference videos do and what
   *             I verified frame by frame.
   * 'ghostline' — the whole line is pre-laid-out in the ghost state and a wave
   *             resolves it left to right. One video uses this, on hero lines.
   */
  build?: 'append' | 'ghostline';
  /** Gap in seconds that forces a new chunk regardless of word count. */
  breakGap?: number;
  color?: string;
}> = ({
  words,
  fps,
  maxWords = 7,
  fontSize = 66,
  breakGap = 0.6,
  color = '#FFFFFF',
  chunks: given,
  reveal = 'blur',
  build = 'append',
}) => {
  const frame = useCurrentFrame();

  const chunks: Word[][] = [];
  let cur: Word[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const prev = words[i - 1];
    const gap = prev ? w.start - prev.end : 0;
    if (cur.length >= maxWords || (prev && gap > breakGap)) {
      chunks.push(cur);
      cur = [];
    }
    cur.push(w);
  }
  if (cur.length) chunks.push(cur);

  const lines = given ?? chunks;
  const t = frame / fps;
  const active = lines.find(
    (c) => t >= c[0].start - 0.08 && t < c[c.length - 1].end + 0.45,
  );
  if (!active) return null;

  return (
    <div
      style={{
        position: 'absolute',
        // Measured: block is 63-70% of frame width, sitting at 72-77% height —
        // low enough to clear her face, high enough to clear platform UI.
        left: '15%',
        right: '15%',
        top: '72%',
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: `${fontSize * 0.09}px ${fontSize * 0.26}px`,
        fontFamily: FONT_CAPTION,
        fontSize,
        fontWeight: 700,
        lineHeight: 1.09,
        color,
        textAlign: 'center',
        // Measured: a 0-offset 35px black glow at ~30% alpha. That single
        // shadow is what keeps the same white caption legible over both a navy
        // room and a cream product page.
        textShadow: '0 0 35px rgba(0,0,0,0.30), 0 2px 6px rgba(0,0,0,0.45)',
      }}
    >
      {active.map((w, i) => {
        const r = revealIn(frame, w.start * fps, 6, reveal);
        // In append mode a word does not exist before its own onset — it does
        // not sit on screen greyed out waiting its turn.
        if (build === 'append' && frame < w.start * fps) return null;
        return (
          <span
            key={i}
            style={{
              opacity: r.opacity,
              filter: `blur(${r.blur}px)`,
              letterSpacing: `${r.tracking}em`,
              display: 'inline-block',
            }}
          >
            {w.text}
          </span>
        );
      })}
    </div>
  );
};
