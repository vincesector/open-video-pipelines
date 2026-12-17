// Dispatches edit.json's flat word list (visual.captions: {word, start, end}
// in CUT frames) to whichever caption style `style.captionStyle` selects --
// see lib/captionStyles/ (the catalogue) and
// skills/raw-edit/references/caption-styles.md (the spec). Only
// job left here: resolve the style id and clamp whisper-overlap once, up
// front, for every style to share (global doctrine, not a per-style rule).
import React from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import {resolveCaptionStyle} from './captionStyles';
import {clampOverlaps} from './captionStyles/shared/phrases';
import type {Caption as EditCaption} from './editSchema';
import {brand} from './brand';

type Props = {
  captions: EditCaption[];
  captionStyle?: string;
  blackoutRanges?: {from: number; to: number}[];
  accent?: string;
};

export const CaptionsLayer: React.FC<Props> = ({
  blackoutRanges = [],
  captions, captionStyle, accent = brand.colors.accent}) => {
  const {fps, width, height} = useVideoConfig();
  if (captions.length === 0) return null;

  const style = resolveCaptionStyle(captionStyle);
  const Component = style.component;

  // Drop any word that overlaps a headline window BEFORE chunking, not after.
  // A headline is the emphasis for its beat; running captions underneath it puts
  // two competing emphases on one passage. Measured on a real render: the headline
  // draws centred at up to 0.075H while batida sits at 0.70H, and on a two-line
  // headline the caption is literally swallowed by it.
  // Filtering the INPUT matters: if you hid the output instead, phrase chunking
  // would still see the hidden words and leave a hole in the middle of a phrase.
  const shown = captions.filter(
    (c) => !blackoutRanges.some((b) => c.start < b.to && c.end > b.from)
  );
  if (shown.length === 0) return null;

  const clamped = clampOverlaps(shown, fps);

  return (
    <AbsoluteFill>
      <Component captions={clamped} accent={accent} fps={fps} width={width} height={height} />
    </AbsoluteFill>
  );
};
