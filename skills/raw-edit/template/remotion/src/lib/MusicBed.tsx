// Plain audio bed with a volume knob. Not "AI music" -- there is no local AI
// music tool and none is invoked here. Renders nothing when
// `visual.music` is null or its file is empty: the bed plays at ONE constant
// low level (no ducking), and the honest default without a file is silence,
// not a crash on a missing asset.
import React from 'react';
import {Audio, staticFile} from 'remotion';
import type {MusicBed as MusicBedType} from './editSchema';

export const MusicBed: React.FC<{music: MusicBedType}> = ({music}) => {
  if (!music || !music.file) return null;
  return <Audio src={staticFile(music.file)} volume={music.volume} />;
};
