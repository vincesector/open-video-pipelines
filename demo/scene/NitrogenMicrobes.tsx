import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {bodyFamily, colors, rgba, shape} from '../../lib/brand';
import type {FullscreenSceneProps} from '../fullscreen/registry';
import {EASE_IN_OUT, Headline, Icon, ICON_ASPECT, SMOOTH, SceneBase, Sprite, Wordmark, enter, idle, lerp, ramp, tz, LEAD, type IconName} from './kit';

// Chip centres as fractions of the mound's drawn box (x across, y down).
const CHIPS: [number, number][] = [
  [0.5, 0.2],
  [0.3, 0.42],
  [0.7, 0.4],
  [0.14, 0.7],
  [0.4, 0.66],
  [0.6, 0.68],
  [0.86, 0.72],
  [0.26, 0.9],
  [0.74, 0.92],
];

const MICROBES: {icon: IconName; side: -1 | 1; x: number; y: number; w: number}[] = [
  {icon: 'microbe_a', side: -1, x: 0.17, y: 0.39, w: 250},
  {icon: 'microbe_b', side: 1, x: 0.78, y: 0.385, w: 180},
  {icon: 'microbe_b', side: -1, x: 0.3, y: 0.29, w: 150},
  {icon: 'microbe_a', side: 1, x: 0.64, y: 0.295, w: 210},
];

// Full screen. A waste mound; "N" chips pop in over it on `nitrogen`; microbes swim in from
// both sides on `microbes`; on `gases` every chip lifts off and turns into a rising gas puff,
// and the mound keeps giving off puffs until the scene leaves.
export const NitrogenMicrobes: React.FC<FullscreenSceneProps> = ({from, to, props}) => {
  const f = useCurrentFrame();
  const {width: W, height: H} = useVideoConfig();
  const u = W / 1080;
  const k = (key: string) => props[key] as number;
  const kN = k('nitrogen');
  const kM = k('microbes');
  const kG = k('gases');

  const moundW = 0.8 * W;
  const moundH = moundW / ICON_ASPECT.mound;
  const moundCx = 0.47 * W;
  const moundBottom = 0.69 * H;
  const moundLeft = moundCx - moundW / 2;
  const moundTop = moundBottom - moundH;
  const mi = idle(f, 0.9, 6 * u, 5 * u, 0.5);

  const push = interpolate(f, [from, to], [1, 1.06]);
  const sheen = ((((f - from) / 46) % 1) + 1) % 1;
  const sheen2 = (sheen + 0.5) % 1;
  const chipD = 90 * u;
  const topOut = 0.2 * H; // puffs leave the visual here

  return (
    <SceneBase orbs={[colors.accent, colors.highlight]}>
      <AbsoluteFill style={{transform: `scale(${push})`, transformOrigin: '47% 52%', willChange: 'transform'}}>
        {/* microbes behind the chips, in front of the backdrop */}
        {MICROBES.map((m, i) => {
          const p = enter(f, kM - LEAD + i * 4, 24);
          const age = Math.max(0, f - (kM - LEAD + i * 4));
          const startX = m.side < 0 ? -0.2 * W : 1.2 * W;
          const wander = idle(f, 7.1 + i * 1.9, 16 * u, 12 * u);
          const yaw = 26 * Math.sin(age / 6.3 + i) + 8 * Math.sin(age / 2.9 + i * 2);
          const pitch = 16 * Math.sin(age / 8.1 + i * 1.7);
          const roll = 7 * Math.sin(age / 5.2 + i) - m.side * 8;
          return (
            <div key={i} style={{position: 'absolute', inset: 0, perspective: 900 * u, opacity: ramp(p, 0, 0.25)}}>
              <Sprite
                name={m.icon}
                w={m.w * u}
                cx={lerp(startX, m.x * W, p) + wander.x}
                cy={m.y * H + (1 - p) * 60 * u * (i % 2 ? -1 : 1) + wander.y}
                transform={`rotateY(${yaw}deg) rotateX(${pitch}deg) rotate(${roll}deg) scaleX(${-m.side})`}
              />
            </div>
          );
        })}

        <Sprite name="mound" w={moundW} cx={moundCx} cy={moundBottom - moundH / 2} origin="50% 100%" transform={`translate(${mi.x}px, ${mi.y}px) rotate(${mi.r}deg)`} />

        {/* a light pass over the mound: a brightened copy of the same image, shown only inside a moving band */}
        <div
          style={{
            position: 'absolute',
            left: moundCx - moundW / 2,
            top: moundBottom - moundH / 2 - moundW / 2,
            width: moundW,
            height: moundW,
            transformOrigin: '50% 100%',
            transform: `translate(${mi.x}px, ${mi.y}px) rotate(${mi.r}deg)`,
            filter: 'brightness(2) saturate(1.15)',
            WebkitMaskImage: `linear-gradient(100deg, transparent ${sheen * 170 - 60}%, black ${sheen * 170 - 37}%, transparent ${sheen * 170 - 14}%), linear-gradient(100deg, transparent ${sheen2 * 170 - 60}%, black ${sheen2 * 170 - 37}%, transparent ${sheen2 * 170 - 14}%)`,
            maskImage: `linear-gradient(100deg, transparent ${sheen * 170 - 60}%, black ${sheen * 170 - 37}%, transparent ${sheen * 170 - 14}%), linear-gradient(100deg, transparent ${sheen2 * 170 - 60}%, black ${sheen2 * 170 - 37}%, transparent ${sheen2 * 170 - 14}%)`,
          }}
        >
          <Icon name="mound" size={moundW} />
        </div>

        {CHIPS.map(([fx, fy], i) => {
          const x0 = moundLeft + fx * moundW;
          const y0 = moundTop + (0.08 + fy * 0.8) * moundH;
          const p = enter(f, kN - LEAD + i * 3, 12);
          const lift = interpolate(f, [kG - LEAD + i * 2, kG - LEAD + i * 2 + 30], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: EASE_IN_OUT});
          const ci = idle(f, 2.3 + i * 1.1, 4 * u, 6 * u, 2);
          const y = lerp(y0, topOut, lift);
          const x = x0 + mi.x * (1 - lift) + Math.sin(lift * 5 + i) * 26 * u * lift;
          const chipO = p * (1 - ramp(lift, 0.04, 0.3));
          const puffO = ramp(lift, 0.04, 0.3) * (1 - ramp(lift, 0.72, 1));
          // after its chip has gone, each spot keeps sending up a smaller puff on a loop
          const loopStart = kG - LEAD + 20 + i * 5;
          const lp = f >= loopStart ? ((f - loopStart) % 44) / 44 : -1;
          return (
            <React.Fragment key={i}>
              {puffO > 0 ? (
                <Sprite name="gas_puff" tint={colors.accent} w={lerp(90, 210, lift) * u} cx={x} cy={y} opacity={puffO * 0.92} transform={`rotate(${lift * 40 * (i % 2 ? 1 : -1)}deg)`} />
              ) : null}
              {lp >= 0 ? (
                <Sprite
                  name="gas_puff"
                  tint={colors.accent}
                  w={lerp(80, 200, lp) * u}
                  cx={x0 + Math.sin(lp * 5 + i) * 22 * u}
                  cy={lerp(y0, topOut, lp)}
                  opacity={Math.sin(Math.PI * lp) * 0.9}
                  transform={`rotate(${lp * 40}deg)`}
                />
              ) : null}
              {chipO > 0 ? (
                <div
                  style={{
                    ...SMOOTH,
                    position: 'absolute',
                    left: x - chipD / 2,
                    top: y - chipD / 2,
                    width: chipD,
                    height: chipD,
                    boxSizing: 'border-box',
                    borderRadius: 999,
                    border: `${shape.card.stroke * 2 * u}px solid ${colors.accent}`,
                    backgroundColor: rgba(colors.panel, 0.94),
                    boxShadow: shape.shadow.label,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: chipO,
                    transform: tz(`translate(${ci.x}px, ${ci.y + mi.y * (1 - lift)}px) rotate(${ci.r}deg) scale(${lerp(0.6, 1, p)})`),
                    fontFamily: bodyFamily,
                    fontWeight: 700,
                    fontSize: 48 * u,
                    lineHeight: 1,
                    color: colors.text,
                  }}
                >
                  N
                </div>
              ) : null}
            </React.Fragment>
          );
        })}
      </AbsoluteFill>

      <Wordmark W={W} H={H} />
      <Headline
        f={f}
        W={W}
        H={H}
        beats={[
          {at: from, segs: ['Inside the waste']},
          {at: kN - LEAD, segs: ['Waste holds ', {em: 'nitrogen'}]},
          {at: kM - LEAD, segs: [{em: 'Microbes'}, ' turn it into gas']},
        ]}
      />
    </SceneBase>
  );
};
