import React from 'react';
import {Composition} from 'remotion';
import {VideoComp} from './VideoComp';
import {DURATION_IN_FRAMES, WIDTH, HEIGHT, FPS} from './timings';

// The composition id below is replaced by scaffold_remotion.py's --name at scaffold time.
export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="__PROJECT__"
      component={VideoComp}
      durationInFrames={DURATION_IN_FRAMES}
      fps={FPS}
      width={WIDTH}
      height={HEIGHT}
    />
  );
};
