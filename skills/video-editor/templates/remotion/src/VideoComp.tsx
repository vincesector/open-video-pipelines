import React from 'react';
import {AbsoluteFill} from 'remotion';
import {CaptionsTrack, CHEST_HEIGHT_BOTTOM} from './CaptionsTrack';

// Scaffolded once by scripts/scaffold_remotion.py; re-running the script never
// overwrites this file (unless --force). Import your scenes from ./scenes and
// sequence them here, e.g.:
//
//   import {Scene01} from './scenes/scene-01';
//   ...
//   <Sequence from={0} durationInFrames={SCENES[0].to - SCENES[0].from}><Scene01 /></Sequence>
export const VideoComp: React.FC = () => {
  return (
    <AbsoluteFill style={{backgroundColor: '#000'}}>
      {/* TODO: wire scenes from ./scenes here */}
      <CaptionsTrack placement={{bottom: CHEST_HEIGHT_BOTTOM}} />
    </AbsoluteFill>
  );
};
