// Big-word headline overlay. Typography ported from dynamic-edit's
// BigWordBehind.tsx (fitText width-bound sizing over height-bound sizing --
// width binds first on a narrow line, so short stacked lines go far bigger
// than one long line ever could). NOT ported: the roto/matte occlusion
// sandwich and lens defocus. Raw-edit has no rotoscoping (no
// track_head, no depth data), so this renders as a plain full-frame card,
// simply on top of the video, not passing behind the subject.
import {fitText} from '@remotion/layout-utils';
import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {displayFaces, headlineStyles, DEFAULT_HEADLINE_STYLE, type HeadlineStyleId} from './displayFaces';

type Props = {
  text: string;
  at: number; // CUT frame
  hold: number; // frames
  styleId?: string;
  inFrames?: number;
  outFrames?: number;
};

const LINE_HEIGHT = 0.86;
const WIDTH_LIMIT = 0.86;
const STACK_HEIGHT_LIMIT = 0.5;

export const HeadlineCard: React.FC<Props> = ({text, at, hold, styleId, inFrames = 9, outFrames = 12}) => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();

  const resolvedStyleId = (styleId && styleId in headlineStyles ? styleId : DEFAULT_HEADLINE_STYLE) as HeadlineStyleId;
  const spec = displayFaces[headlineStyles[resolvedStyleId].face];

  const start = at - inFrames;
  const releaseStart = at + hold;
  const end = releaseStart + outFrames;
  if (frame < start || frame > end) return null;

  const enter = interpolate(frame, [start, at], [0, 1], {
    easing: Easing.bezier(0, 0, 0.2, 1),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const exit = interpolate(frame, [releaseStart, end], [1, 0], {
    easing: Easing.bezier(0.4, 0, 1, 1),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const t = Math.min(enter, exit);

  const rows = text.toUpperCase().split(/\s+/);
  const longest = rows.reduce((a, b) => (a.length >= b.length ? a : b));
  const byWidth = fitText({
    text: longest,
    withinWidth: width * WIDTH_LIMIT,
    fontFamily: spec.fontFamily,
    fontWeight: spec.fontWeight,
    letterSpacing: spec.letterSpacing,
  }).fontSize;
  const byHeight = (height * STACK_HEIGHT_LIMIT) / (rows.length * LINE_HEIGHT);
  const fontSize = Math.min(byWidth, byHeight);

  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', opacity: t}}>
      <div
        style={{
          fontFamily: spec.fontFamily,
          fontWeight: spec.fontWeight,
          letterSpacing: spec.letterSpacing,
          fontSize,
          lineHeight: LINE_HEIGHT,
          color: '#ffffff',
          textAlign: 'center',
          whiteSpace: 'nowrap',
          transform: `scale(${1 + (1 - t) * 0.06})`,
          textShadow: '0 6px 30px rgba(0,0,0,0.55), 0 2px 8px rgba(0,0,0,0.6)',
          willChange: 'transform',
        }}
      >
        {rows.map((row, i) => (
          <div key={`${row}-${i}`}>{row}</div>
        ))}
      </div>
    </AbsoluteFill>
  );
};
