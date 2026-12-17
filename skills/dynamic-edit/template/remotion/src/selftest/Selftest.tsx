import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {KineticCaption, type KineticGroup} from '../lib/KineticCaption';
import {LogoCard} from '../lib/LogoCard';
import {SceneTransition} from '../lib/SceneTransition';
import {colors, displayFamily, markText, rgba, bodyFamily, shape} from '../lib/brand';
import {punchScale} from '../lib/punchIn';

// 5 s at 30 fps. Proves the house look end to end with the template's own components:
// gradient plate from the brand colours, brand mark card, display-font headline, a word-timed
// kinetic caption with one emphasis word, one punch-in at 2 s and a fade+blur to an end frame at 4 s.
export const SELFTEST_FRAMES = 150;

const words = ['This', 'is', 'the', 'house', 'look', 'working'];
const AT = [14, 22, 30, 38, 52, 64];
const groups: KineticGroup[] = [
  {from: 14, to: 104, words: words.map((w, i) => ({w, at: AT[i], emphasis: w === 'house'}))},
];

const END_FROM = 112;
const END_FRAMES = 12;

export const Selftest: React.FC = () => {
  const frame = useCurrentFrame();
  const scale = punchScale(frame, [{at: 60, hold: 20, preset: 'standard'}]);
  const t = Math.min(1, Math.max(0, (frame - END_FROM) / END_FRAMES));
  const mainOpacity = 1 - t;
  const mainBlur = t * shape.transition.blur;
  const hasMark = markText() !== '';

  return (
    <AbsoluteFill style={{backgroundColor: colors.base}}>
      <AbsoluteFill style={{opacity: mainOpacity, filter: mainBlur > 0.05 ? `blur(${mainBlur}px)` : undefined}}>
        <AbsoluteFill
          style={{
            transform: `scale(${scale})`,
            background: `radial-gradient(ellipse at 70% 30%, ${rgba(colors.accent, 0.35)} 0%, transparent 55%), radial-gradient(ellipse at 20% 90%, ${rgba(colors.secondary, 0.3)} 0%, transparent 60%), linear-gradient(135deg, ${colors.base} 0%, ${colors.panel} 100%)`,
          }}
        />
        {!hasMark && (
          <div
            style={{
              position: 'absolute',
              left: 120,
              top: 80,
              fontFamily: bodyFamily,
              fontWeight: 700,
              fontSize: 26,
              letterSpacing: 3,
              color: colors.muted,
            }}
          >
            HOUSE DEFAULT, NO BRAND SET
          </div>
        )}
        <div
          style={{
            position: 'absolute',
            right: 120,
            top: 160,
            width: 760,
            textAlign: 'right',
            fontFamily: displayFamily,
            fontSize: 150,
            lineHeight: 1,
            textTransform: 'uppercase',
            color: colors.text,
            textShadow: shape.shadow.kinetic_text,
            opacity: interpolate(frame, [0, 12], [0, 1], {extrapolateRight: 'clamp'}),
          }}
        >
          Selftest <span style={{color: colors.accent}}>pass</span>
        </div>
        <KineticCaption groups={groups} side="left" />
        {/* after the caption so its scrim never washes the mark out */}
        <LogoCard logos={[]} from={4} to={SELFTEST_FRAMES} side="left" x={0.5} y={0.84} />
      </AbsoluteFill>
      <SceneTransition
        event={{type: 'scene', from: END_FROM, to: SELFTEST_FRAMES + 60, comp: 'selftest', transitionFrames: END_FRAMES}}
      >
        <AbsoluteFill
          style={{
            background: `linear-gradient(135deg, ${colors.panel} 0%, ${colors.base} 100%)`,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <LogoCard logos={[]} from={END_FROM - 1} to={SELFTEST_FRAMES + 60} x={0.5} y={0.46} />
          <div
            style={{
              position: 'absolute',
              top: '66%',
              width: '100%',
              textAlign: 'center',
              fontFamily: displayFamily,
              fontSize: 90,
              textTransform: 'uppercase',
              color: colors.accent,
            }}
          >
            End frame
          </div>
        </AbsoluteFill>
      </SceneTransition>
    </AbsoluteFill>
  );
};
