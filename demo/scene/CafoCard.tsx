import React from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import {bodyFamily, colors, rgba, shape} from '../../lib/brand';
import {displayFaces, defaultDisplayFace} from '../../lib/displayFaces';
import {SMOOTH, cardSurface, enter, fadeOut, idle, land, lerp, ramp, tz, LEAD} from './kit';
import type {FxProps} from './types';

const ROWS = [
  {key: 'concentrated', letter: 'C', rest: 'oncentrated'},
  {key: 'animal', letter: 'A', rest: 'nimal'},
  {key: 'feeding', letter: 'F', rest: 'eeding'},
  {key: 'operations', letter: 'O', rest: 'perations'},
];

// Chest card, layer front. Four rows spell the acronym. The card enters on `card` holding its
// first row only and grows by one row on each later word (it never shows those before their word), and on `cafos`
// the same four letter elements travel up into one "CAFO" stamp while the card grows a header
// for it and an accent underline draws to the stamp's width.
export const CafoCard: React.FC<FxProps> = ({from, to, props, f}) => {
  const {width: W, height: H} = useVideoConfig();
  const u = W / 1080;
  const k = (key: string) => props[key] as number;
  const face = displayFaces[defaultDisplayFace];

  const cardW = 0.56 * W;
  const left = 0.18 * W;
  const padX = 30 * u;
  const padY = 18 * u;
  const rowH = 62 * u;
  const headH = 88 * u;
    const bottom = 0.69 * H;

  // the card lands on `card` (default: the first row's word) and never before the window opens, or it
  // would pop in half way through its enter
  const pCard = enter(f, Math.max(from, (props.card === undefined ? k('concentrated') : k('card')) - LEAD));
  const g = enter(f, k('cafos') - LEAD, 16); // gather: letters to the stamp, header opens
  const line = enter(f, k('cafos') - LEAD + 8, 12);
  const gone = fadeOut(f, to, 10);
  const bob = idle(f, 0.7, 4 * u, 7 * u);

  // one 0 to 1 per row: the first arrives with the card, the others on their words
  const rowIn = ROWS.map((r, i) => (i === 0 ? 1 : land(f, k(r.key), 12)));
  const rowsShown = rowIn.reduce((a, b) => a + b, 0);
  const h = padY * 2 + headH * g + rowH * rowsShown;
  const top = bottom - h;

  const letterSize = 54 * u;
  const slot = 46 * u; // one letter slot in the row column
  const stampScale = 1.42;
  const stampSlot = slot * stampScale * 0.86;
  const wordX = padX + slot + 18 * u;

  return (
    <AbsoluteFill style={{opacity: gone}}>
      <div
        style={{
          ...SMOOTH,
          ...cardSurface(u, rgba(colors.accent, 0.9)),
          position: 'absolute',
          left,
          top,
          width: cardW,
          height: h,
          opacity: pCard,
          transform: tz(`translate(${bob.x}px, ${bob.y + (1 - pCard) * shape.card.enter_offset * u}px)`),
          overflow: 'hidden',
        }}
      >
        {ROWS.map((r, i) => {
          const lit = i === 0 ? pCard : rowIn[i];
          // a short accent wash behind the row as it lights, settling to a faint tint
          const flash = lit * (0.07 + 0.2 * (1 - ramp(f, k(r.key) - LEAD + 4, k(r.key) - LEAD + 22)));
          const rowTop = padY + headH * g + rowH * rowIn.slice(0, i).reduce((a, b) => a + b, 0);
          const li = idle(f, 1.3 + i, 2.2 * u, 1.6 * u);
          const lx = lerp(padX, padX + i * stampSlot, g);
          const ly = lerp(rowTop + (rowH - letterSize * 1.1) / 2, padY + 4 * u, g);
          return (
            <React.Fragment key={r.key}>
              <div
                style={{
                  position: 'absolute',
                  left: 10 * u,
                  right: 10 * u,
                  top: rowTop + 3 * u,
                  height: rowH - 6 * u,
                  borderRadius: shape.card.radius * u,
                  backgroundColor: rgba(colors.accent, flash),
                }}
              />
              {/* the letter: one element for the row and for the stamp */}
              <div
                style={{
                  ...SMOOTH,
                  position: 'absolute',
                  left: lx,
                  top: ly,
                  width: slot,
                  height: letterSize * 1.1,
                  textAlign: 'center',
                  transformOrigin: '0% 0%',
                  transform: tz(`translate(${li.x * (1 - g)}px, ${li.y * (1 - g)}px) scale(${lerp(1, stampScale, g)})`),
                  fontFamily: face.fontFamily,
                  fontWeight: face.fontWeight,
                  fontSize: letterSize,
                  lineHeight: 1.1,
                }}
              >
                <span style={{position: 'absolute', left: 0, right: 0, color: colors.accent, opacity: lit}}>{r.letter}</span>
              </div>
              {/* the full word; slides into the letter column once the big letter has left */}
              <div
                style={{
                  ...SMOOTH,
                  position: 'absolute',
                  left: lerp(wordX, padX + 4 * u, g),
                  top: rowTop,
                  height: rowH,
                  display: 'flex',
                  alignItems: 'center',
                  opacity: lit,
                  transform: tz(`translateX(${(1 - lit) * 16 * u}px)`),
                  fontFamily: bodyFamily,
                  fontWeight: 700,
                  fontSize: 40 * u,
                  letterSpacing: -0.4 * u,
                  color: colors.text,
                  whiteSpace: 'nowrap',
                }}
              >
                <span style={{color: colors.accent}}>{r.letter}</span>
                {r.rest}
              </div>
            </React.Fragment>
          );
        })}
        {/* accent underline, drawn to the stamp's width */}
        <div
          style={{
            position: 'absolute',
            left: padX,
            top: padY + 4 * u + letterSize * 1.1 * stampScale - 4 * u,
            width: stampSlot * 3 + slot * stampScale,
            height: 5 * u,
            borderRadius: 999,
            backgroundColor: colors.accent,
            transformOrigin: '0% 50%',
            transform: `scaleX(${line})`,
            opacity: g,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
