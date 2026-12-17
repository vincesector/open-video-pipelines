import React from 'react';
import {AbsoluteFill, Img, OffthreadVideo, useCurrentFrame, useVideoConfig} from 'remotion';
import {EASE, ramp} from './motion';

/**
 * The screen recording takes the whole frame.
 *
 * The reference cuts to these through a 3-4 frame dip to black rather than a
 * dissolve — a dissolve between a face and a dense UI just looks like mud. Once
 * inside, the recording is never static: a slow push plus a drift keeps it
 * alive, and a vignette holds the eye off the edges where the UI is cropped.
 *
 * Duration is deliberately long compared with the floating devices. A viewer
 * needs ~2s before they can read an unfamiliar interface at all.
 */
export const ScreenTakeover: React.FC<{
  src: string;
  kind?: 'video' | 'image';
  /** Normalised focal point to push toward, 0-1. Aim at the thing you mean. */
  focus?: {x: number; y: number};
  startAt?: number;
  duration: number;
  /** Scale at the start and end of the push. */
  from?: number;
  to?: number;
  dipFrames?: number;
  vignette?: number;
}> = ({
  src,
  kind = 'video',
  focus = {x: 0.5, y: 0.5},
  startAt = 0,
  duration,
  from = 1.06,
  to = 1.22,
  dipFrames = 4,
  vignette = 0.5,
}) => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const f = frame - startAt;
  if (f < 0 || f > duration) return null;

  const t = Math.min(1, f / duration);
  const scale = from + (to - from) * EASE.inOut(t);

  // Push toward the focal point rather than the centre.
  const ox = (0.5 - focus.x) * width * (scale - 1);
  const oy = (0.5 - focus.y) * height * (scale - 1);

  // Dip to black on the way in and on the way out.
  const dipIn = ramp(f, 0, dipFrames, 1, 0, 'out');
  const dipOut = ramp(f, duration - dipFrames, dipFrames, 0, 1, 'in');

  return (
    <AbsoluteFill style={{backgroundColor: '#000', overflow: 'hidden'}}>
      <AbsoluteFill
        style={{transform: `scale(${scale}) translate(${ox}px, ${oy}px)`}}
      >
        {kind === 'video' ? (
          <OffthreadVideo src={src} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
        ) : (
          <Img src={src} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
        )}
      </AbsoluteFill>

      <AbsoluteFill
        style={{
          pointerEvents: 'none',
          background: `radial-gradient(115% 72% at 50% 48%, rgba(0,0,0,0) 40%, rgba(0,0,0,${vignette}) 100%)`,
        }}
      />
      <AbsoluteFill
        style={{backgroundColor: '#000', opacity: Math.max(dipIn, dipOut)}}
      />
    </AbsoluteFill>
  );
};
