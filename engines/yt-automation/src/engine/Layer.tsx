import React from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import {useCamera} from './Camera';

// Named parallax ratios (stage = 1.0 is the camera anchor).
export const FAR = 0.12;
export const BG = 0.4;
export const STAGE = 1.0;
export const FG = 1.35;
export const SCREEN = 0.0;

// World layers build on a 25%-bleed overscan canvas so a camera move never reveals an edge.
export const WORLD_WIDTH = 2400;
export const WORLD_HEIGHT = 1350;

export const Layer: React.FC<{
  ratio: number;
  tint?: string;
  desaturate?: number; // 0-1, additional desaturation stacked on top of the automatic depth falloff
  /**
   * Depth-of-field blur in px for this layer, in THIS scene. Blur is a per-scene
   * creative choice (a pointer to where the viewer should look), not a constant
   * of the layer, so it is always passed in explicitly. Animate it by passing an
   * interpolated value — ramps read best when they coincide with a camera move.
   */
  blur?: number;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ratio, tint, desaturate, blur, style, children}) => {
  const camera = useCamera();
  const {width, height} = useVideoConfig();

  // SCREEN is pinned: it receives no camera transform at all, and never blurs.
  if (ratio === SCREEN) {
    return <AbsoluteFill style={style}>{children}</AbsoluteFill>;
  }

  const translateX = -camera.x * ratio;
  const translateY = -camera.y * ratio;
  const scale = 1 + (camera.zoom - 1) * ratio;

  // Atmospheric perspective: ~10% saturation / ~6% contrast lost per step back from STAGE.
  // FAR (two steps back) and BG (one step back) are the only named steps behind stage;
  // anything at STAGE/FG or in front keeps full color.
  const stepsBack = ratio >= STAGE ? 0 : ratio <= FAR ? 2 : 1;
  const autoSaturate = 100 - stepsBack * 10;
  const autoContrast = 100 - stepsBack * 6;
  const finalSaturate = autoSaturate * (1 - (desaturate ?? 0));

  return (
    <div
      style={{
        position: 'absolute',
        left: (width - WORLD_WIDTH) / 2,
        top: (height - WORLD_HEIGHT) / 2,
        width: WORLD_WIDTH,
        height: WORLD_HEIGHT,
        transform: `translate(${translateX}px, ${translateY}px) scale(${scale})`,
        filter: [
          `saturate(${finalSaturate}%)`,
          `contrast(${autoContrast}%)`,
          blur ? `blur(${blur}px)` : '',
        ]
          .filter(Boolean)
          .join(' '),
        ...style,
      }}
    >
      {tint ? (
        <div style={{position: 'absolute', inset: 0, background: tint, mixBlendMode: 'multiply', opacity: 0.15}} />
      ) : null}
      {children}
    </div>
  );
};
