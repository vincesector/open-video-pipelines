// Punch-in wrapper for visual.zooms. edit.json only carries {at, hold, scale}
// (edit.json schema) -- no per-zoom transform-origin or ease timing, because
// raw-edit has no track_head.py face data to anchor a per-shot origin
// intelligently. One fixed origin for every zoom, roughly chest-height
// center framing for a typical talking-head shot. Ease in/out durations are
// template constants, the same fixed-duration approach BigWordBehind.tsx
// uses for its enter/exit, not authored per event.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
import type {Zoom} from './editSchema';

const ORIGIN = '50% 42%';
const IN_FRAMES = 10;
const OUT_FRAMES = 14;

const scaleAt = (frame: number, zooms: Zoom[]): number => {
  for (const z of zooms) {
    const start = z.at - IN_FRAMES;
    const releaseStart = z.at + z.hold;
    const end = releaseStart + OUT_FRAMES;
    if (frame < start || frame > end) continue;
    if (frame <= z.at) {
      return interpolate(frame, [start, z.at], [1, z.scale], {
        easing: Easing.out(Easing.cubic),
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
    }
    if (frame <= releaseStart) return z.scale;
    return interpolate(frame, [releaseStart, end], [z.scale, 1], {
      easing: Easing.inOut(Easing.cubic),
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
  }
  return 1;
};

export const ZoomWrapper: React.FC<{zooms: Zoom[]; children: React.ReactNode}> = ({zooms, children}) => {
  const frame = useCurrentFrame();
  const scale = scaleAt(frame, zooms);
  return (
    <AbsoluteFill style={{overflow: 'hidden'}}>
      <div style={{width: '100%', height: '100%', transform: `scale(${scale})`, transformOrigin: ORIGIN, willChange: 'transform'}}>
        {children}
      </div>
    </AbsoluteFill>
  );
};
