import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {bodyFamily, colors, rgba, shape} from '../../lib/brand';
import type {FullscreenSceneProps} from '../fullscreen/registry';
import {Chip, EASE_IN_OUT, Headline, Icon, SMOOTH, SceneBase, Wordmark, cardSurface, enter, idle, lerp, ramp, tz, LEAD} from './kit';

const COLS = 40;
const ROWS = 25;
const N = 10; // blocks per side once the camera has pulled back
const HERO_C = 4;
const HERO_R = 4;

const DOTS = Array.from({length: COLS * ROWS}, (_, i) => {
  const c = i % COLS;
  const r = Math.floor(i / COLS);
  return {c, r, d: (c + r * 0.9) / (COLS - 1 + (ROWS - 1) * 0.9)};
});

// Other blocks fill outward from the first one, ring by ring.
const BLOCKS = Array.from({length: N * N}, (_, i) => {
  const c = i % N;
  const r = Math.floor(i / N);
  return {c, r, dist: Math.hypot(c - HERO_C, (r - HERO_R) * 0.8) + ((c * 7 + r * 13) % 5) * 0.04};
})
  .filter((b) => !(b.c === HERO_C && b.r === HERO_R))
  .sort((a, b) => a.dist - b.dist)
  .map((b, order) => ({...b, order}));

const fmt = (n: number) => n.toLocaleString('en-US');

// Full screen. 1,000 dots fill on `thousand1`; from `sometimes` one continuous pull-back of the
// same layer shows that block as one cell of a 10 x 10 arrangement while the other 99 fill and
// the counter climbs to 100,000 on `thousand2`, the first block keeping a "1,000" tag so one
// cell has a value; on `confined` a fence snaps round the grid and squeezes it to about half
// its size, the gaps between the blocks closing.
export const HerdCount: React.FC<FullscreenSceneProps> = ({from, to, props}) => {
  const f = useCurrentFrame();
  const {width: W, height: H} = useVideoConfig();
  const u = W / 1080;
  const k = (key: string) => props[key] as number;
  const k1 = k('thousand1');
  const kS = k('sometimes');
  const k2 = k('thousand2');
  const kC = k('confined');

  // --- stage 1: the first thousand ---
  const sweepEnd = k1 - 3;
  const sweepDur = Math.max(14, Math.min(34, sweepEnd - from - 22));
  const sweepStart = sweepEnd - sweepDur;
  const sweep = ramp(f, sweepStart, sweepEnd);

  // --- stage 2: pull back, one continuous scale of the same world layer ---
  const pitch = 21 * u;
  const BW = COLS * pitch;
  const BH = ROWS * pitch;
  const G = 72 * u;
  const squeeze = interpolate(f, [kC - LEAD + 5, kC - LEAD + 27], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: EASE_IN_OUT});
  const gq = G * (1 - 0.94 * squeeze);
  const worldW = N * BW + (N - 1) * G;
  const s1 = BW / worldW;
  const zoomStart = kS - 3;
  const zoomEnd = Math.max(zoomStart + 16, k2 - 9);
  const zt = interpolate(f, [zoomStart, zoomEnd], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: EASE_IN_OUT});
  const s = Math.pow(s1, zt) * lerp(1, 0.66, squeeze);
  const view = (1 / Math.pow(s1, zt) - 1) / (1 / s1 - 1); // 0 on the hero block, 1 on the whole field
  const bx = (c: number) => (c - (N - 1) / 2) * (BW + gq);
  const by = (r: number) => (r - (N - 1) / 2) * (BH + gq);
  const camX = lerp((HERO_C - (N - 1) / 2) * (BW + G), 0, view);
  const camY = lerp((HERO_R - (N - 1) / 2) * (BH + G), 0, view);

  const stageCx = 0.47 * W;
  const stageCy = 0.385 * H;
  const viewTop = 0.185 * H;
  const viewH = 0.39 * H;

  // blocks fill between the start of the pull-back and `thousand2`
  const fillEnd = k2 - 3;
  const fillStart = lerp(zoomStart, fillEnd, 0.3);
  const perBlock = (fillEnd - fillStart) / BLOCKS.length;
  const filled = Math.max(0, Math.min(BLOCKS.length, Math.floor((f - fillStart) / perBlock) + 1));

  const count = f >= fillEnd ? 100000 : f >= fillStart ? 1000 * (1 + filled) : f >= sweepEnd ? 1000 : Math.round(1000 * sweep);

  // --- stage 3: the fence ---
  const snap = interpolate(f, [kC - LEAD, kC - LEAD + 6], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const fieldW = (N * BW + (N - 1) * gq) * s;
  const fieldH = (N * BH + (N - 1) * gq) * s;
  const fencePad = lerp(34, 12, squeeze) * u;
  const fenceW = fieldW + fencePad * 2;
  const fenceH = fieldH + fencePad * 2;
  const pChip = enter(f, kC - LEAD + 6, 14);
  // the "1,000" tag on the first block: on once the pull-back shows it as one cell among many
  const pTag = enter(f, lerp(zoomStart, zoomEnd, 0.72), 14);
  const tagX = stageCx + (bx(HERO_C) - camX) * s;
  const tagY = stageCy + (by(HERO_R) - BH / 2 - camY) * s;

  const push = interpolate(f, [from, to], [1, 1.045]);
  const float = idle(f, 0.4, 5 * u, 7 * u);
  const underlay = ramp(zt, 0.35, 0.9) * 0.42;
  const dotR = 6.2 * u;

  // counter landings: a short accent wash on the panel at each number
  const hit = Math.max(1 - ramp(f, k1 - 3, k1 + 16), 1 - ramp(f, k2 - 3, k2 + 16)) * (f >= k1 - 3 ? 1 : 0);
  const ci = idle(f, 2.2, 3 * u, 4 * u);
  const cow = idle(f, 3.9, 0, 3 * u, 2.2);

  return (
    <SceneBase>
      <AbsoluteFill style={{transform: `translate(${float.x}px, ${float.y}px) scale(${push})`, transformOrigin: '47% 42%', willChange: 'transform'}}>
        {/* the camera window on the dot field; soft edges so the pull-back has no hard crop */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: viewTop,
            width: W,
            height: viewH,
            overflow: 'hidden',
            WebkitMaskImage: 'linear-gradient(180deg, transparent 0%, black 7%, black 93%, transparent 100%)',
            maskImage: 'linear-gradient(180deg, transparent 0%, black 7%, black 93%, transparent 100%)',
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: 0,
              height: 0,
              transformOrigin: '0 0',
              transform: `translate(${stageCx - camX * s}px, ${stageCy - viewTop - camY * s}px) scale(${s})`,
              willChange: 'transform',
            }}
          >
            {zt > 0
              ? BLOCKS.map((b) => {
                  const t0 = fillStart + b.order * perBlock;
                  const p = ramp(f, t0, t0 + 7);
                  const wave = 0.84 + 0.16 * Math.sin((f - (b.c + b.r) * 5) / 6.5);
                  return (
                    <div
                      key={`${b.c}-${b.r}`}
                      style={{
                        position: 'absolute',
                        left: bx(b.c) - BW / 2,
                        top: by(b.r) - BH / 2,
                        width: BW,
                        height: BH,
                        boxSizing: 'border-box',
                        borderRadius: shape.card.radius * 1.4 * u,
                        border: `${4 * u}px solid ${rgba(colors.text, 0.16 * ramp(zt, 0, 0.25) * (1 - p))}`,
                      }}
                    >
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          opacity: p * wave,
                          transform: `scale(${lerp(0.7, 1, p)})`,
                          borderRadius: shape.card.radius * 1.4 * u,
                          backgroundColor: rgba(colors.accent, underlay),
                          backgroundImage: `radial-gradient(circle, ${colors.accent} ${dotR}px, ${rgba(colors.accent, 0)} ${dotR + 0.8 * u}px)`,
                          backgroundSize: `${pitch}px ${pitch}px`,
                        }}
                      />
                    </div>
                  );
                })
              : null}

            {/* the first block: 1,000 real dots */}
            <div
              style={{
                position: 'absolute',
                left: bx(HERO_C) - BW / 2,
                top: by(HERO_R) - BH / 2,
                width: BW,
                height: BH,
                borderRadius: shape.card.radius * 1.4 * u,
                backgroundColor: rgba(colors.accent, underlay),
                outline: `${(3 * u) / s}px solid ${rgba(colors.text, ramp(zt, 0.5, 1))}`,
                outlineOffset: (3 * u) / s,
              }}
            >
              {DOTS.map((d, i) => {
                const t0 = sweepStart + d.d * (sweepDur - 5);
                const p = ramp(f, t0, t0 + 5);
                const wave = 0.86 + 0.14 * Math.sin((f - (d.c + d.r) * 1.6) / 5);
                const scan = 0.16 + 0.1 * Math.sin((f - (d.c + d.r) * 1.6) / 5);
                return (
                  <div
                    key={i}
                    style={{
                      position: 'absolute',
                      left: d.c * pitch + pitch / 2 - dotR,
                      top: d.r * pitch + pitch / 2 - dotR,
                      width: dotR * 2,
                      height: dotR * 2,
                      borderRadius: 999,
                      backgroundColor: colors.accent,
                      opacity: lerp(scan, wave, p),
                    }}
                  />
                );
              })}
            </div>
          </div>

          {/* fence: snaps on, then squeezes with the grid */}
          {snap > 0 ? (
            <div
              style={{
                position: 'absolute',
                left: stageCx - fenceW / 2,
                top: stageCy - viewTop - fenceH / 2,
                width: fenceW,
                height: fenceH,
                boxSizing: 'border-box',
                border: `${5 * u}px solid ${colors.alert}`,
                borderRadius: shape.card.radius * 2.2 * u,
                opacity: snap,
                transform: `scale(${lerp(1.07, 1, snap)})`,
              }}
            />
          ) : null}
        </div>

        {snap > 0 ? (
          <div style={{position: 'absolute', left: stageCx - fenceW / 2 + 26 * u, top: stageCy - fenceH / 2, transform: 'translateY(-50%)'}}>
            <Chip text="Confined area" u={u} p={pChip} size={30} stroke={colors.alert} fill={colors.panel} />
          </div>
        ) : null}

        {/* what one block is worth: a tag on the outlined first block, with a short stem down to it */}
        {pTag > 0 ? (
          <div style={{position: 'absolute', left: tagX, top: tagY, opacity: pTag * (1 - 0.999 * ramp(squeeze, 0, 0.35))}}>
            <div
              style={{
                position: 'absolute',
                left: -1.5 * u,
                top: -30 * u,
                width: 3 * u,
                height: 30 * u,
                backgroundColor: colors.text,
                transformOrigin: '50% 100%',
                transform: `scaleY(${pTag})`,
              }}
            />
            <div style={{position: 'absolute', left: 0, top: -30 * u, transform: 'translate(-50%, -100%)'}}>
              <Chip text="1,000" u={u} p={pTag} size={34} stroke={colors.text} fill={colors.panel} />
            </div>
          </div>
        ) : null}

        {/* counter */}
        <div
          style={{
            ...SMOOTH,
            ...cardSurface(u, rgba(colors.accent, 0.35 + 0.65 * hit), 2),
            position: 'absolute',
            left: stageCx - 320 * u,
            top: 0.59 * H,
            width: 640 * u,
            height: 156 * u,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 22 * u,
            backgroundImage: `linear-gradient(180deg, ${rgba(colors.accent, 0.22 * hit)} 0%, ${rgba(colors.accent, 0.04)} 100%)`,
            transform: tz(`translate(${ci.x}px, ${ci.y}px)`),
          }}
        >
          <div style={{transform: `translateY(${cow.y}px) rotate(${cow.r}deg)`, willChange: 'transform'}}>
            <Icon name="cow" size={112 * u} />
          </div>
          <div
            style={{
              minWidth: 70 * u,
              textAlign: 'center',
              fontFamily: bodyFamily,
              fontWeight: 800,
              fontSize: 112 * u,
              lineHeight: 1,
              letterSpacing: -3 * u,
              fontVariantNumeric: 'tabular-nums',
              color: colors.text,
            }}
          >
            {fmt(count)}
          </div>
        </div>
      </AbsoluteFill>

      <Wordmark W={W} H={H} />
      <Headline
        f={f}
        W={W}
        H={H}
        beats={[
          {at: from, segs: ['How many animals?']},
          {at: k1 - LEAD, segs: ['At least ', {em: '1,000'}, ' animals']},
          {at: k2 - LEAD, segs: ['Up to ', {em: '100,000'}, ' animals']},
          {at: kC - LEAD, segs: ['Packed into a ', {em: 'small'}, ' space']},
        ]}
      />
    </SceneBase>
  );
};
