import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {shape} from './brand';
import type {SceneEvent} from './plan';

// HARD RULE: no zigzag "teeth" shutter, ever. It was removed from this component on
// purpose because it looks cheesy.
// Scene boundaries are a fade with blur (default) or a plain fade; a liquid stinger is the
// only other acceptable transition, and it must be built as its own thing, not a shutter.

type Props = {event: SceneEvent; children: React.ReactNode};

/**
 * 0 at `from` (hidden), 1 through the steady middle, back to 0 by `to`. The first
 * `transitionFrames` ramp it up and the last `transitionFrames` ramp it down, so the in and
 * out read as mirror images of each other. A scene that runs to the last frame of the video (an end
 * card) has no out: it holds to the end, because fading it would show the footage again for a moment.
 */
const openness = (frame: number, from: number, to: number, transitionFrames: number, holdEnd: boolean): number => {
  const t = frame - from;
  const dur = Math.max(1, to - from);
  const inEnd = Math.min(transitionFrames, dur);
  const outStart = Math.max(0, dur - transitionFrames);
  const ease = Easing.inOut(Easing.cubic);
  if (t <= inEnd) {
    return interpolate(t, [0, inEnd], [0, 1], {easing: ease, extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  }
  if (t >= outStart && !holdEnd) {
    return interpolate(t, [outStart, dur], [1, 0], {easing: ease, extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  }
  return 1;
};

/** Wraps a fullscreen scene for [event.from, event.to] with a fade + blur (default) or a plain fade. */
export const SceneTransition: React.FC<Props> = ({event, children}) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const o = openness(frame, event.from, event.to, event.transitionFrames ?? shape.transition.frames, event.to >= durationInFrames - 1);
  const blur = event.transition === 'fade' ? 0 : interpolate(o, [0, 1], [shape.transition.blur, 0]);
  const scale = interpolate(o, [0, 1], [shape.transition.settle_scale, 1]);
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{opacity: o, transform: `scale(${scale})`, filter: blur > 0.05 ? `blur(${blur}px)` : undefined}}>
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
