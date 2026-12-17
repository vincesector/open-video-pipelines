// Zoom transform (punch-in / release easing around a focal point)
// and Stage.tsx, with the release-easing fix called out in references/zooms.md: "release"
// gets its own Easing.inOut(Easing.cubic) branch instead of falling through to the
// shared "push"/quad default.
//
// Hard rule (references/zooms.md): zooms only ever transform the talking-head layer or
// the webcam-card layer, never the screenshare/content layer, never the full frame
// during a screenshare/both run. Wrap the whole child tree in <ZoomTrack> for a
// talking-head scene; for a "both" run use the useZoomAt() hook to drive DualCard's
// camScale/camOrigin props instead (engine.tsx), targeting only the webcam card.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';

export type ZoomEvent = {
  from: number; // frame
  to: number; // frame
  startScale: number;
  endScale: number;
  origin: string; // CSS transform-origin, e.g. "50% 30%"
  type: 'push' | 'punch' | 'release';
};

const easeFor = (type: ZoomEvent['type']) => {
  if (type === 'punch') return Easing.out(Easing.cubic);
  if (type === 'release') return Easing.inOut(Easing.cubic);
  return Easing.inOut(Easing.quad);
};

// The hold is free: once frame passes an event's `to`, its endScale holds until the
// next event's `from`. A punch-hold-release only needs two ZoomEvent entries, not
// three -- don't add a redundant flat-scale "hold" event.
const scaleAt = (frame: number, zooms: ZoomEvent[]): {scale: number; origin: string} => {
  let scale = 1;
  let origin = zooms[0]?.origin ?? '50% 40%';
  for (const z of zooms) {
    if (frame < z.from) break;
    if (frame >= z.from && frame <= z.to) {
      scale = interpolate(frame, [z.from, z.to], [z.startScale, z.endScale], {
        easing: easeFor(z.type),
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
      origin = z.origin;
      return {scale, origin};
    }
    scale = z.endScale;
    origin = z.origin;
  }
  return {scale, origin};
};

export const useZoomAt = (zooms: ZoomEvent[]): {scale: number; origin: string} => {
  const frame = useCurrentFrame();
  return scaleAt(frame, zooms);
};

// Wraps children in the live zoom transform. panX, if given, must be applied BEFORE
// scale (translateX is in screen px; scale(...) translateX(...) would amplify the
// pan and fly the subject off-screen, see references/zooms.md). overflow: hidden is
// required so a scaled child never bleeds past the frame edge.
export const ZoomTrack: React.FC<{zooms: ZoomEvent[]; panX?: number; children: React.ReactNode}> = ({
  zooms,
  panX = 0,
  children,
}) => {
  const {scale, origin} = useZoomAt(zooms);
  const transform = panX ? `translateX(${panX}px) scale(${scale})` : `scale(${scale})`;
  return (
    <AbsoluteFill style={{overflow: 'hidden'}}>
      <div style={{width: '100%', height: '100%', transform, transformOrigin: origin, willChange: 'transform'}}>
        {children}
      </div>
    </AbsoluteFill>
  );
};
