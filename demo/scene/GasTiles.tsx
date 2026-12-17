import React from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import {bodyFamily, colors, rgba, shape} from '../../lib/brand';
import {SMOOTH, enter, fadeOut, idle, land, lerp, tz, LEAD, STAGGER} from './kit';
import type {FxProps} from './types';

type Part = string | {sub: string};
const TILES: {key: string; formula: Part[]; name: string; tint: string}[] = [
  {key: 'ammonia', formula: ['NH', {sub: '3'}], name: 'Ammonia', tint: colors.accent},
  {key: 'nitrous', formula: ['N', {sub: '2'}, 'O'], name: 'Nitrous oxide', tint: colors.secondary},
  {key: 'nitrogen', formula: ['NO', {sub: 'x'}], name: 'Nitrogen oxides', tint: colors.highlight},
];

// Chest row, layer front. Three square cells like a periodic table: the formula on top, the
// name below. Each cell arrives on its own word, already filled (no empty cell is ever shown), its
// border tinted like its plume behind the speaker.
export const GasTiles: React.FC<FxProps> = ({to, props, f}) => {
  const {width: W, height: H} = useVideoConfig();
  const u = W / 1080;
  const k = (key: string) => props[key] as number;
  const gone = fadeOut(f, to, 12);

  const size = 244 * u;
  const gap = 24 * u;
  const rowW = size * 3 + gap * 2;
  const left = 0.46 * W - rowW / 2;
  const top = 0.545 * H;

  return (
    <AbsoluteFill style={{opacity: gone}}>
      {TILES.map((t, i) => {
        const p = land(f, k(t.key));
        const pName = enter(f, k(t.key) - LEAD + STAGGER, 12);
        const bob = idle(f, 1.9 + i * 2.1, 3 * u, 6 * u, 0.5);
        const stroke = shape.card.stroke * 1.5 * u;
        return (
          <div
            key={t.key}
            style={{
              ...SMOOTH,
              position: 'absolute',
              left: left + i * (size + gap),
              top,
              width: size,
              height: size,
              opacity: p,
              transform: tz(`translate(${bob.x}px, ${bob.y + (1 - p) * shape.card.enter_offset * u}px) rotate(${bob.r}deg)`),
            }}
          >
            <div
              style={{
                position: 'absolute',
                inset: 0,
                boxSizing: 'border-box',
                borderRadius: shape.card.radius * 1.6 * u,
                border: `${stroke}px solid ${t.tint}`,
                backgroundColor: rgba(colors.panel, shape.card.fill_alpha),
                backgroundImage: `linear-gradient(180deg, ${rgba(t.tint, 0.16)} 0%, ${rgba(t.tint, 0)} 62%)`,
                boxShadow: shape.shadow.label,
                transform: `scale(${lerp(0.9, 1, p)})`,
              }}
            />
            <div
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: 34 * u,
                textAlign: 'center',
                opacity: p,
                transform: `translateY(${(1 - p) * 12 * u}px)`,
                fontFamily: bodyFamily,
                fontWeight: 800,
                fontSize: 84 * u,
                lineHeight: 1.1,
                letterSpacing: -2 * u,
                color: colors.text,
                whiteSpace: 'nowrap',
              }}
            >
              {t.formula.map((part, j) =>
                typeof part === 'string' ? (
                  <span key={j}>{part}</span>
                ) : (
                  <span key={j} style={{fontSize: '0.56em', position: 'relative', top: '0.22em', letterSpacing: 0, marginLeft: '0.04em'}}>
                    {part.sub}
                  </span>
                ),
              )}
            </div>
            <div
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 30 * u,
                textAlign: 'center',
                opacity: pName,
                transform: `translateY(${(1 - pName) * 8 * u}px)`,
                fontFamily: bodyFamily,
                fontWeight: 700,
                fontSize: 27 * u,
                letterSpacing: -0.3 * u,
                color: colors.text,
                whiteSpace: 'nowrap',
              }}
            >
              {t.name}
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
