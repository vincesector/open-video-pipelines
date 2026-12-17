import React from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import {colors} from '../../lib/brand';
import {ICON_ASPECT, Sprite, enter, fadeOut, idle, lerp, LEAD} from './kit';
import type {FxProps} from './types';

// Layer behind. One tinted gas column per gas, each on its word. A column has a visible source:
// its narrow foot is set well below the shoulder line (or the crown), so the speaker hides it and
// the column reads as gas coming up from behind him. It grows upward from that foot, then small
// puffs keep leaving the shoulder line and rising along it. No text here; the tiles in front
// carry the names.
const PLUMES = [
  // cx, w: centre and width of the column; foot: y of its lower tip; source: y where it clears the speaker
  {key: 'ammonia', tint: colors.accent, cx: 0.12, w: 0.37, foot: 0.7, source: 0.53, seed: 1.2},
  {key: 'nitrous', tint: colors.secondary, cx: 0.87, w: 0.33, foot: 0.67, source: 0.51, seed: 2.9},
  {key: 'nitrogen', tint: colors.highlight, cx: 0.41, w: 0.5, foot: 0.6, source: 0.075, seed: 4.4},
];
const PUFFS = 3;
const PUFF_PERIOD = 54;

export const GasPlumes: React.FC<FxProps> = ({to, props, f}) => {
  const {width: W, height: H} = useVideoConfig();
  const u = W / 1080;
  const k = (key: string) => props[key] as number;
  const gone = fadeOut(f, to, 12);

  return (
    <AbsoluteFill style={{opacity: gone}}>
      {PLUMES.map((p) => {
        const start = k(p.key) - LEAD;
        const grow = enter(f, start, 22);
        const age = Math.max(0, f - start);
        const w = p.w * W;
        const h = w / ICON_ASPECT.gas_plume;
        const foot = p.foot * H;
        // puffs travel from the source line to the head of the column
        const travel = Math.min(h * 0.62, p.source * H + 0.02 * H);
        return (
          <React.Fragment key={p.key}>
            {/* two layers of the same column, out of phase, so it keeps churning; the foot never moves */}
            {[0, 1].map((layer) => {
              const sway = idle(f, p.seed + layer * 2.3, 7 * u, 0, 1.8);
              const breathe = 1 + 0.025 * Math.sin(age / 17 + layer * 1.7);
              const s = layer ? 0.88 : 1;
              return (
                <Sprite
                  key={layer}
                  name="gas_plume"
                  tint={p.tint}
                  w={w * s}
                  cx={p.cx * W + (layer ? 16 * u : 0)}
                  cy={foot - (h * s) / 2}
                  opacity={grow * (layer ? 0.5 : 0.9)}
                  origin="50% 100%"
                  transform={`translateX(${sway.x}px) skewX(${sway.r}deg) scale(${lerp(0.8, 1, grow) * breathe}, ${lerp(0.25, 1, grow) * breathe})`}
                />
              );
            })}
            {Array.from({length: PUFFS}, (_, i) => {
              const t = (((age - 10) / PUFF_PERIOD + i / PUFFS) % 1 + 1) % 1;
              const drift = idle(f, p.seed * 3 + i * 2.1, 14 * u, 0);
              const side = (i - (PUFFS - 1) / 2) * 0.22 * w;
              return (
                <Sprite
                  key={`puff-${i}`}
                  name="gas_puff"
                  tint={p.tint}
                  w={w * lerp(0.2, 0.42, t)}
                  cx={p.cx * W + side + drift.x}
                  cy={p.source * H + 0.03 * H - travel * t}
                  opacity={(age > 10 ? 1 : 0) * grow * 0.85 * Math.sin(Math.PI * t) ** 0.8}
                />
              );
            })}
          </React.Fragment>
        );
      })}
    </AbsoluteFill>
  );
};
