import React from 'react';
import {AbsoluteFill, OffthreadVideo, Sequence, staticFile} from 'remotion';
import {CaptionsLayer} from '../lib/CaptionsLayer';

// 6 frames at 30fps. Long enough that a caption entrance never overlaps a
// headline landing, short enough that it never eats a whole word.
const HEADLINE_CAPTION_LEAD_FRAMES = 6;
import {cutOffsets, EMPTY_VISUAL, type EditFile} from '../lib/editSchema';
import {HeadlineCard} from '../lib/HeadlineCard';
import {InsertsLayer} from '../lib/InsertsLayer';
import {MusicBed} from '../lib/MusicBed';
import {ZoomWrapper} from '../lib/zoom';

export type EditProps = {edit: EditFile};

// Panel rule 2, applied to this template rather than the panel: an
// artifact this comp cannot render must fail soft and visibly, never a blank
// frame or a thrown error. editType currently supports "limpa" only --
// split-screen has no component anywhere in this codebase (verified fact) -- so anything else renders this instead of pretending to work.
const UnsupportedEditType: React.FC<{editType: string}> = ({editType}) => (
  <AbsoluteFill style={{backgroundColor: '#3a3a3a', justifyContent: 'center', alignItems: 'center'}}>
    <div style={{color: '#ddd', fontFamily: 'monospace', fontSize: 28, textAlign: 'center', padding: 40}}>
      raw-edit template does not implement editType &quot;{editType}&quot;.{'\n'}
      Only &quot;limpa&quot; renders in this build.
    </div>
  </AbsoluteFill>
);

export const Edit: React.FC<EditProps> = ({edit}) => {
  if (edit.style.editType !== 'limpa') {
    return <UnsupportedEditType editType={edit.style.editType} />;
  }

  const offsets = cutOffsets(edit.beats);
  const visual = edit.visual ?? EMPTY_VISUAL;

  return (
    <AbsoluteFill style={{backgroundColor: '#000'}}>
      <ZoomWrapper zooms={visual.zooms}>
        {edit.beats.map((beat) => (
          <Sequence key={beat.id} from={offsets[beat.id]} durationInFrames={beat.out - beat.in} layout="none">
            <AbsoluteFill>
              <OffthreadVideo src={staticFile(edit.source)} trimBefore={beat.in} trimAfter={beat.out} />
            </AbsoluteFill>
          </Sequence>
        ))}
      </ZoomWrapper>

      <InsertsLayer inserts={visual.inserts} />

      {visual.headlines.map((h) => (
        <HeadlineCard key={`${h.at}-${h.text}`} text={h.text} at={h.at} hold={h.hold} styleId={edit.style.headlineStyle} />
      ))}

      {/* A headline IS the emphasis for its beat. Running captions underneath it
          gives two competing emphases on one passage, which is the same mistake as
          stacking two punches on one beat. Measured on a real render: the headline
          renders centred at up to 0.075H and the caption sits at 0.70H, so on a
          two-line headline the caption is literally swallowed by it.
          Captions are suppressed for the duration of every headline, plus a short
          lead-in so the caption is not mid-entrance when the headline lands. */}
      <CaptionsLayer
        captions={visual.captions}
        captionStyle={edit.style.captionStyle}
        accent={edit.style.accent}
        blackoutRanges={visual.headlines.map((h) => ({
          from: h.at - HEADLINE_CAPTION_LEAD_FRAMES,
          to: h.at + h.hold,
        }))}
      />

      <MusicBed music={visual.music} />
    </AbsoluteFill>
  );
};
