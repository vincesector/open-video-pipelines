import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {EASE} from './motion';

export type CamMove = {
  at: number;      // frame the move starts
  dur: number;     // frames
  scale?: number;  // target scale
  x?: number;      // target offset, px
  y?: number;
  curve?: keyof typeof EASE;
};

/**
 * One continuous virtual camera over the whole composition.
 *
 * The reference almost never hard-cuts inside a scene — it re-frames. Moves are
 * 12-20 frames, ease-out, and land on a value that HOLDS until the next move.
 * Chain them; each move starts from wherever the previous one ended.
 */
export const HudCam: React.FC<{
  moves: CamMove[];
  children: React.ReactNode;
}> = ({moves, children}) => {
  const frame = useCurrentFrame();

  let scale = moves[0]?.scale ?? 1;
  let x = 0;
  let y = 0;
  let fromS = scale;
  let fromX = 0;
  let fromY = 0;

  for (const m of moves) {
    const targetS = m.scale ?? fromS;
    const targetX = m.x ?? fromX;
    const targetY = m.y ?? fromY;
    if (frame >= m.at) {
      const t = Math.min(1, (frame - m.at) / m.dur);
      const e = EASE[m.curve ?? 'inOut'](t);
      scale = fromS + (targetS - fromS) * e;
      x = fromX + (targetX - fromX) * e;
      y = fromY + (targetY - fromY) * e;
      if (t >= 1) {
        fromS = targetS;
        fromX = targetX;
        fromY = targetY;
      }
    }
  }

  return (
    <AbsoluteFill
      style={{
        transform: `scale(${scale}) translate(${x}px, ${y}px)`,
        transformOrigin: 'center center',
      }}
    >
      {children}
    </AbsoluteFill>
  );
};
