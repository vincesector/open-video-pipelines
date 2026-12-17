import React from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import {bodyFamily, colors, rgba, shape} from '../../lib/brand';
import {Chip, Icon, ICON_ASPECT, Rich, SMOOTH, cardSurface, enter, fadeOut, idle, land, lerp, tz, LEAD, type IconName} from './kit';
import type {FxProps} from './types';

const TILES: {key: string; icon: IconName; label: string}[] = [
  {key: 'piled', icon: 'pile', label: 'Piled up'},
  {key: 'lagoon', icon: 'lagoon', label: 'Manure lagoon'},
  {key: 'fields', icon: 'field', label: 'Spread on fields'},
];

/** 0 to 1 sawtooth for the dot that keeps travelling along a connector. */
const travel = (t: number): number => (((t / 34) % 1) + 1) % 1;

// Chest card, layer front. The card lands on `piled` holding its header and its first tile, and
// widens by one tile on each of the next two words while a dotted connector draws to the new
// tile (no empty slot is ever shown). A "Fertilizer" chip lands under the third tile on `fertilizer`.
export const WasteRoute: React.FC<FxProps> = ({from, to, props, f}) => {
  const {width: W, height: H} = useVideoConfig();
  const u = W / 1080;
  const k = (key: string) => props[key] as number;

  const padX = 20 * u;
  const padY = 18 * u;
  const headH = 58 * u;
  const tileW = 248 * u;
  const gap = 40 * u;
  const iconBox = 150 * u;
  const tileH = iconBox + 50 * u;
  const cardH = padY + headH + 10 * u + tileH + 30 * u;
  const bottom = 0.688 * H;
  const top = bottom - cardH;
  const tileTop = padY + headH + 10 * u;

  // never start before the window opens, or the card would pop in half way through its enter
  const pCard = enter(f, Math.max(from, k('piled') - LEAD));
  const pIn = TILES.map((t, i) => (i === 0 ? pCard : land(f, k(t.key))));
  // the row of tiles is centred in the card; the card is as wide as its header until the row outgrows it
  const rowW = tileW + (tileW + gap) * (pIn[1] + pIn[2]);
  const cardW = lerp(lerp(520 * u, 2 * tileW + gap + padX * 2, pIn[1]), 3 * tileW + 2 * gap + padX * 2, pIn[2]);
  const left = 0.46 * W - cardW / 2;
  const rowLeft = (cardW - rowW) / 2;
  const gone = fadeOut(f, to, 10);
  const bob = idle(f, 2.9, 4 * u, 6 * u);
  const pChip = land(f, k('fertilizer'));
  const ci = idle(f, 6.1, 3 * u, 3 * u, 1.5);

  return (
    <AbsoluteFill style={{opacity: gone}}>
      <div
        style={{
          ...SMOOTH,
          position: 'absolute',
          left,
          top,
          width: cardW,
          height: cardH,
          opacity: pCard,
          transform: tz(`translate(${bob.x}px, ${bob.y + (1 - pCard) * shape.card.enter_offset * u}px)`),
        }}
      >
        <div style={{...cardSurface(u, rgba(colors.accent, 0.9)), position: 'absolute', inset: 0}} />
        <div
          style={{
            position: 'absolute',
            left: padX + 6 * u,
            top: padY,
            height: headH,
            display: 'flex',
            alignItems: 'center',
            fontFamily: bodyFamily,
            fontWeight: 800,
            fontSize: 42 * u,
            letterSpacing: -0.8 * u,
            color: colors.text,
            whiteSpace: 'nowrap',
          }}
        >
          <span>
            <Rich segs={['Where the ', {em: 'waste'}, ' goes']} />
          </span>
        </div>

        {TILES.map((t, i) => {
          const p = pIn[i];
          const x = rowLeft + i * (tileW + gap);
          const ii = idle(f, 3.3 + i * 1.7, 2 * u, 3.5 * u, 2);
          const a = ICON_ASPECT[t.icon];
          const side = a >= 1 ? iconBox * 1.12 : iconBox;
          return (
            <React.Fragment key={t.key}>
              {/* connector into this tile: dots revealed left to right, then one dot keeps travelling */}
              {i > 0 ? (
                <div
                  style={{
                    position: 'absolute',
                    left: x - gap - 26 * u,
                    top: tileTop + iconBox * 0.52,
                    width: gap + 52 * u,
                    height: 6 * u,
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: 0,
                      height: '100%',
                      width: `${enter(f, k(t.key) - LEAD - 4, 12) * 100}%`,
                      backgroundImage: `radial-gradient(circle, ${colors.accent} ${2.6 * u}px, ${rgba(colors.accent, 0)} ${3 * u}px)`,
                      backgroundSize: `${13 * u}px ${6 * u}px`,
                      backgroundRepeat: 'repeat-x',
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      top: -2 * u,
                      left: `${travel(f - k(t.key)) * 100}%`,
                      width: 10 * u,
                      height: 10 * u,
                      marginLeft: -5 * u,
                      borderRadius: 999,
                      backgroundColor: colors.text,
                      opacity: p * Math.sin(Math.PI * travel(f - k(t.key))),
                    }}
                  />
                </div>
              ) : null}
              {/* the tile: solid accent border, arrives with its icon */}
              <div
                style={{
                  position: 'absolute',
                  left: x,
                  top: tileTop,
                  width: tileW,
                  height: tileH,
                  boxSizing: 'border-box',
                  borderRadius: shape.card.radius * 1.4 * u,
                  border: `${shape.card.stroke * u}px solid ${rgba(colors.accent, 0.75 * p)}`,
                  backgroundColor: rgba(colors.accent, 0.07 * p),
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  left: x + (tileW - side) / 2,
                  top: tileTop + 4 * u + (iconBox - side) / 2,
                  width: side,
                  height: side,
                  opacity: p,
                  transform: `translate(${ii.x}px, ${ii.y + (1 - p) * 18 * u}px) rotate(${ii.r}deg) scale(${lerp(0.82, 1, p)})`,
                  willChange: 'transform',
                }}
              >
                <Icon name={t.icon} size={side} />
              </div>
              <div
                style={{
                  ...SMOOTH,
                  position: 'absolute',
                  left: x,
                  top: tileTop + iconBox + 2 * u,
                  width: tileW,
                  height: 42 * u,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: p,
                  transform: tz(`translateY(${(1 - p) * 10 * u}px)`),
                  fontFamily: bodyFamily,
                  fontWeight: 700,
                  fontSize: 27 * u,
                  letterSpacing: -0.3 * u,
                  color: colors.text,
                  whiteSpace: 'nowrap',
                }}
              >
                {t.label}
              </div>
            </React.Fragment>
          );
        })}

        {/* the payoff chip, on the card's lower edge under the third tile */}
        <div
          style={{
            position: 'absolute',
            left: rowLeft + 2 * (tileW + gap) + tileW / 2,
            top: cardH,
            transform: 'translate(-50%, -50%)',
          }}
        >
          <Chip text="Fertilizer" u={u} p={pChip} size={28} fill={colors.highlight} stroke={colors.highlight} color={colors.base} dx={ci.x} dy={ci.y} rot={ci.r} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
