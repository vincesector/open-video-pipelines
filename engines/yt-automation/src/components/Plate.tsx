import React from 'react';
import {Img, staticFile, useCurrentFrame} from 'remotion';

/**
 * A generated transparent PNG asset placed in the world at a given depth layer.
 *
 * ALL illustrative art enters a scene through this component — objects are
 * generated images (codex $imagegen, chroma-keyed), never drawn in code.
 * Code's job is what sits ON them: `children` renders inside the plate's box
 * (e.g. a UI drawn onto a monitor's blank screen) and travels with it.
 *
 * `x`/`y` are world coordinates of the plate's CENTER (or of its bottom edge
 * when anchor="bottom", which is what you want for anything grounded).
 *
 * Every plate carries a slow idle float so nothing on screen is ever parked.
 */
export const Plate: React.FC<{
  src: string;
  x: number;
  y: number;
  width: number;
  anchor?: 'center' | 'bottom';
  flip?: boolean;
  opacity?: number;
  floatAmount?: number;
  floatSeed?: number;
  tiltAmount?: number;
  children?: React.ReactNode;
  style?: React.CSSProperties;
}> = ({
  src,
  x,
  y,
  width,
  anchor = 'center',
  flip = false,
  opacity = 1,
  floatAmount = 14,
  floatSeed = 0,
  tiltAmount = 1.1,
  children,
  style,
}) => {
  const frame = useCurrentFrame();

  // Two incommensurate periods per axis so the wander never visibly loops,
  // phase-offset by seed so sibling plates don't move in lockstep.
  // Two sine components per axis at incommensurate periods: the sum never repeats
  // on a period the eye can lock onto, so the wander reads organic rather than pendular.
  const driftY =
    Math.sin((frame + floatSeed * 37) * ((2 * Math.PI) / 150)) * floatAmount +
    Math.sin((frame + floatSeed * 23) * ((2 * Math.PI) / 91) + 1.7) * floatAmount * 0.35;
  const driftX =
    Math.sin((frame + floatSeed * 53) * ((2 * Math.PI) / 205) + 0.9) * floatAmount * 0.55 +
    Math.sin((frame + floatSeed * 17) * ((2 * Math.PI) / 118) + 2.4) * floatAmount * 0.25;
  const tilt =
    Math.sin((frame + floatSeed * 29) * ((2 * Math.PI) / 178) + 2.1) * tiltAmount +
    Math.sin((frame + floatSeed * 41) * ((2 * Math.PI) / 97) + 0.4) * tiltAmount * 0.3;

  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width,
        transform: [
          `translate(-50%, ${anchor === 'bottom' ? '-100%' : '-50%'})`,
          `translate(${driftX.toFixed(3)}px, ${driftY.toFixed(3)}px)`,
          `rotate(${tilt.toFixed(3)}deg)`,
          flip ? 'scaleX(-1)' : '',
        ]
          .filter(Boolean)
          .join(' '),
        opacity,
        ...style,
      }}
    >
      <Img src={staticFile(src)} style={{width: '100%', display: 'block'}} />
      {children}
    </div>
  );
};
