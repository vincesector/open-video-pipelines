// Shared depth-compositing / motion-graphics engine.
// Vox/collage engine (Push, Cutout, Ghost,
// Bokeh, useWiggle, ZoomPulse) and Stage
// (CropVideo, dual-card layout). See references/depth-compositing.md for the camera-rig
// math and references/zooms.md for the dual-card zoom-targeting fix baked into DualCard
// below. Do not rewrite these primitives per project; import them from here.
import React, {useId} from 'react';
import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
  spring,
  Easing,
} from 'remotion';

export const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

// ---------------------------------------------------------------------------
// Camera rig + parallax (references/depth-compositing.md)
// ---------------------------------------------------------------------------

export const FOCAL = 1000;

export type Camera = {x: number; y: number; zoom: number};

// damping: 200 is deliberate here: a camera dolly move never bounces. Never use
// this damping value on text/UI entrances that need to visibly settle (see
// references/remotion-gotchas.md); useStutterPop below uses a normal spring instead.
export const useCameraRig = (startFrame = 0, durationInFrames = 45): Camera => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = spring({frame: frame - startFrame, fps, durationInFrames, config: {damping: 200}});
  return {
    x: interpolate(t, [0, 1], [0, 60]),
    y: interpolate(t, [0, 1], [0, -20]),
    zoom: interpolate(t, [0, 1], [1, 1.35]),
  };
};

// One layer of a 2.5D scene. k = FOCAL / (FOCAL + depth): near layers (small depth)
// move and scale close to 1:1 with the camera, far layers barely shift. This is the
// same pinhole projection as an After Effects camera, no CSS 3D needed (and CSS
// preserve-3d silently flattens under opacity/filter/overflow anyway, so don't use it).
export const Layer: React.FC<{
  src: string;
  depth: number;
  camera: Camera;
  blurPx?: number;
  style?: React.CSSProperties;
}> = ({src, depth, camera, blurPx = 0, style}) => {
  const k = FOCAL / (FOCAL + depth);
  return (
    <AbsoluteFill
      style={{
        transform: `translate(${(-camera.x * k).toFixed(2)}px, ${(-camera.y * k).toFixed(2)}px) scale(${1 + (camera.zoom - 1) * k})`,
        filter: blurPx ? `blur(${blurPx}px)` : undefined,
        ...style,
      }}
    >
      <Img src={staticFile(src)} style={{width: '100%', height: '100%', objectFit: 'contain'}} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Push / ZoomPulse: the two camera-level scale effects (never 12fps-stepped)
// ---------------------------------------------------------------------------

// Slow linear scale drift, foreground-only, over the scene duration. amount 0.03-0.045
// is a push, not a zoom: barely perceptible frame-to-frame, only obvious over the
// full scene.
export const Push: React.FC<{durF: number; children: React.ReactNode; amount?: number}> = ({
  durF,
  children,
  amount = 0.045,
}) => {
  const frame = useCurrentFrame();
  const sc = interpolate(frame, [0, durF], [1, 1 + amount], clamp);
  return <AbsoluteFill style={{transform: `scale(${sc})`}}>{children}</AbsoluteFill>;
};

// Eased-in, hold, eased-out scale punch on a beat (an anchor word), with its own
// transformOrigin. Nestable inside Push (pulse rides on top of the slower drift).
export type ZoomBeat = {at: number; hold: number; scale?: number; origin?: string; inF?: number; outF?: number};

export const ZoomPulse: React.FC<{beats: ZoomBeat[]; children: React.ReactNode}> = ({beats, children}) => {
  const frame = useCurrentFrame();
  let scale = 1;
  let origin = '50% 50%';
  for (const b of beats) {
    const inF = b.inF ?? 5;
    const outF = b.outF ?? 8;
    const peak = b.scale ?? 1.12;
    const outStart = b.at + inF + b.hold;
    if (frame >= b.at && frame < outStart + outF) {
      origin = b.origin ?? '50% 50%';
      scale =
        frame < b.at + inF
          ? interpolate(frame, [b.at, b.at + inF], [1, peak], {...clamp, easing: Easing.out(Easing.cubic)})
          : frame < outStart
            ? peak
            : interpolate(frame, [outStart, outStart + outF], [peak, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
      break;
    }
  }
  return (
    <AbsoluteFill style={{transform: `scale(${scale})`, transformOrigin: origin, willChange: 'transform'}}>
      {children}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Idle life: stop-motion wiggle + stutter-pop entrance (12fps-stepped, on purpose)
// ---------------------------------------------------------------------------

// 12fps print stutter-pop: fade accompanies reveal. Normal spring (damping ~11), not
// damping:200 -- this entrance must visibly settle.
export const useStutterPop = (delayFrames: number, opts?: {from?: number}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const local = Math.max(0, frame - delayFrames);
  const q = Math.floor(local / 2.5) * 2.5;
  const s = spring({frame: q, fps, config: {damping: 11, mass: 0.6, stiffness: 150}});
  const scale = interpolate(s, [0, 1], [opts?.from ?? 0.65, 1]);
  const op = interpolate(local, [0, 5], [0, 1], clamp);
  return {scale, op, visible: frame >= delayFrames};
};

// 12fps-quantized sine idle jitter, seeded per layer so multiple cutouts don't move
// in lockstep. Depth-tier amplitude guide: fore ~1.0-1.4x base amp, mid ~0.5-0.7x, bg 0
// (a static bg layer should never wiggle, see StaticBackground below).
export const useWiggle = (seed: number, ampR = 1.4, ampY = 7, speed = 0.09) => {
  const frame = useCurrentFrame();
  const q = Math.floor(frame / 2.5) * 2.5;
  const r = Math.sin((q + seed * 37) * speed) * ampR;
  const y = Math.cos((q + seed * 23) * speed * 0.82) * ampY;
  return `translateY(${y.toFixed(2)}px) rotate(${r.toFixed(3)}deg)`;
};

// ---------------------------------------------------------------------------
// Depth cues: Cutout (fore, wiggling), Ghost (behind, blurred echo), Bokeh (in
// front of the mid-ground subject, drifting)
// ---------------------------------------------------------------------------

export const Cutout: React.FC<{
  src: string;
  delayF: number;
  style: React.CSSProperties;
  popFrom?: number;
  seed?: number;
  amp?: number;
}> = ({src, delayF, style, popFrom, seed = 1, amp = 1.4}) => {
  const {scale, op, visible} = useStutterPop(delayF, {from: popFrom});
  const wig = useWiggle(seed, amp, 7);
  if (!visible) return null;
  return (
    <Img
      src={staticFile(src)}
      style={{position: 'absolute', transform: `${wig} scale(${scale})`, opacity: op, willChange: 'transform, opacity', ...style}}
    />
  );
};

export const Ghost: React.FC<{src?: string; text?: string; style: React.CSSProperties; blur?: number; op?: number}> = ({
  src,
  text,
  style,
  blur = 8,
  op = 0.16,
}) =>
  src ? (
    <Img src={staticFile(src)} style={{position: 'absolute', filter: `blur(${blur}px) grayscale(30%)`, opacity: op, ...style}} />
  ) : (
    <div style={{position: 'absolute', filter: `blur(${blur}px)`, opacity: op, lineHeight: 1, ...style}}>{text}</div>
  );

export const Bokeh: React.FC<{src: string; seed: number; style: React.CSSProperties; blur?: number; op?: number}> = ({
  src,
  seed,
  style,
  blur = 13,
  op = 0.36,
}) => {
  const frame = useCurrentFrame();
  const y = Math.sin((frame + seed * 31) * 0.035) * 16;
  const r = Math.cos((frame + seed * 17) * 0.03) * 2.5;
  return (
    <Img
      src={staticFile(src)}
      style={{position: 'absolute', filter: `blur(${blur}px)`, opacity: op, transform: `translateY(${y.toFixed(2)}px) rotate(${r.toFixed(2)}deg)`, ...style}}
    />
  );
};

// ---------------------------------------------------------------------------
// Grain + static background (references/remotion-gotchas.md: inline SVG feTurbulence,
// never a CSS data-URI background-image, that breaks the filter id lookup)
// ---------------------------------------------------------------------------

export const GrainOverlay: React.FC<{opacity?: number; blend?: React.CSSProperties['mixBlendMode']}> = ({
  opacity = 0.04,
  blend = 'overlay',
}) => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const filterId = `grain-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const seed = Math.floor((frame + 2) / 2.5);
  return (
    <AbsoluteFill style={{pointerEvents: 'none', opacity, mixBlendMode: blend}}>
      <svg width={width} height={height}>
        <filter id={filterId}>
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves={2} stitchTiles="stitch" seed={seed} />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width={width} height={height} filter={`url(#${filterId})`} />
      </svg>
    </AbsoluteFill>
  );
};

// Background renders OUTSIDE any camera transform, always static: this wrapper is
// meant to sit outside useCameraRig/Layer/Push entirely. It can still have
// texture-level life (grain reseed, a slow light-breathing gradient) but must never
// pan, scale, or travel with the camera -- get this backwards and the scene reads as
// zooming into a hole rather than moving through real space.
export const StaticBackground: React.FC<{children?: React.ReactNode; breathe?: boolean; color?: string}> = ({
  children,
  breathe = true,
  color,
}) => {
  const frame = useCurrentFrame();
  const breath = breathe ? 0.05 + 0.02 * Math.sin((frame / 900) * Math.PI * 2) : 0;
  return (
    <AbsoluteFill style={color ? {backgroundColor: color} : undefined}>
      {children}
      {breathe ? (
        <AbsoluteFill
          style={{
            background: 'radial-gradient(140% 90% at 50% 28%, rgba(255,252,240,1) 0%, rgba(255,252,240,0) 60%)',
            opacity: breath,
            mixBlendMode: 'soft-light',
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// CropVideo + DualCard: talking-head / screenshare footage compositing
// (ported from Stage.tsx). See references/zooms.md for the dual-card fix below.
// ---------------------------------------------------------------------------

export type Crop = {x: number; y: number; w: number; h: number};

// Renders the source video so that `crop` (in source pixels) fills a w x h box.
export const CropVideo: React.FC<{
  file: string;
  crop: Crop;
  w: number;
  h: number;
  muted?: boolean;
  srcW?: number;
  srcH?: number;
}> = ({file, crop, w, h, muted, srcW = 1920, srcH = 1080}) => {
  const s = w / crop.w;
  return (
    <div style={{width: w, height: h, overflow: 'hidden', position: 'relative'}}>
      <OffthreadVideo
        src={staticFile(file)}
        muted={muted}
        style={{
          position: 'absolute',
          width: srcW * s,
          height: srcH * s,
          left: -crop.x * s,
          top: -crop.y * s,
          maxWidth: 'none',
          maxHeight: 'none',
        }}
      />
    </div>
  );
};

// Screenshare content card (top) + webcam card (below), on a dark stage.
//
// Correctness note (references/zooms.md): the original Stage.tsx wraps BOTH cards in
// one scale(...) transform, which pushes the whole stage on a zoom. video-editor's
// hard rule is that a zoom during a "both" run may only ever target the webcam-card
// layer, never the content card. So camScale/camOrigin below apply ONLY to the cam
// card's own wrapper div; the content card is an untransformed sibling. Drive
// camScale/camOrigin from useZoomAt() in ZoomTrack.tsx.
export const DualCard: React.FC<{
  file: string;
  contentCrop: Crop;
  camCrop: Crop;
  camScale?: number;
  camOrigin?: string;
  srcW?: number;
  srcH?: number;
}> = ({file, contentCrop, camCrop, camScale = 1, camOrigin = '50% 50%', srcW, srcH}) => {
  const postW = 990;
  const postH = Math.round((postW / contentCrop.w) * contentCrop.h);
  const camW = camCrop.w >= 380 ? 760 : 600;
  const camH = Math.round((camW / camCrop.w) * camCrop.h);
  const camTop = Math.min(1050, 150 + postH + 70);

  return (
    <AbsoluteFill style={{backgroundColor: '#0B0E12'}}>
      <AbsoluteFill
        style={{background: 'radial-gradient(1000px 1400px at 50% 25%, #161B22 0%, #0B0E12 60%, #0B0E12 100%)'}}
      />
      <GrainOverlay opacity={0.05} />
      <div
        style={{
          position: 'absolute',
          left: (1080 - postW) / 2,
          top: 150,
          borderRadius: 28,
          overflow: 'hidden',
          border: '1px solid rgba(255,255,255,0.14)',
          boxShadow: '0 30px 80px rgba(0,0,0,0.65)',
        }}
      >
        <CropVideo file={file} crop={contentCrop} w={postW} h={postH} srcW={srcW} srcH={srcH} />
      </div>
      <div
        style={{
          position: 'absolute',
          left: (1080 - camW) / 2,
          top: camTop,
          borderRadius: 28,
          overflow: 'hidden',
          border: '1px solid rgba(255,255,255,0.16)',
          boxShadow: '0 30px 90px rgba(0,0,0,0.8)',
          transform: `scale(${camScale})`,
          transformOrigin: camOrigin,
          willChange: 'transform',
        }}
      >
        <CropVideo file={file} crop={camCrop} w={camW} h={camH} muted srcW={srcW} srcH={srcH} />
      </div>
    </AbsoluteFill>
  );
};
