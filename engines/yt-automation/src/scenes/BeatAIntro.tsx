import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
import {CameraProvider, useDrift} from '../engine/Camera';
import {BG, FAR, FG, Layer, SCREEN, STAGE} from '../engine/Layer';
import {theme} from '../engine/theme';
import {display as fontFamily} from '../engine/fonts';
import {Plate} from '../components/Plate';
import {Grain, Vignette, mono} from '../components/sceneKit';
import {Sfx} from '../components/Sfx';

/**
 * BEAT A — INTRO TITLE, "The drop" (6s / 180f).
 *
 * The camera falls in and stops hard: 26 frames of violence, then a camera that will
 * not move again. Every other beat is a deliberate operator move with long holds, so
 * the tempo here is what makes the first impression confidence rather than patience.
 *
 * TYPE TREATMENT: a hero, not captions. An earlier version boxed every word in its own
 * slab, which read as burned-in subtitles and looked cheap at title scale. This is
 * clean unboxed display type, revealed LINE BY LINE behind a rising mask, with a kicker
 * above and one amber accent word. No per-word chrome.
 */

// PLACEHOLDER: the creator has not supplied the title yet.
const TITLE = 'I automated my whole video pipeline';
const KICKER = 'no editor touched this';
const STAGES = ['storyboard', 'images', 'voice', 'timing', 'assembly', 'render'];

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.22, 1, 0.36, 1);

/** Break the title into balanced lines so the hero block always sits well. */
const toLines = (t: string): string[] => {
  const w = t.split(' ');
  if (w.length <= 3) return [t];
  const mid = Math.ceil(w.length / 2);
  return [w.slice(0, mid).join(' '), w.slice(mid).join(' ')];
};

const LINES = toLines(TITLE);
const titleSize = LINES.length === 1 ? 132 : LINES.join(' ').length > 32 ? 104 : 120;

export const BeatAIntro: React.FC = () => {
  const frame = useCurrentFrame();

  // The drop: fall 482px with a hard decelerate, overshoot 22px, then absorb the stop.
  const camY =
    frame <= 26
      ? interpolate(frame, [0, 26], [-460, 22], {...clamp, easing: Easing.bezier(0.16, 1, 0.3, 1)})
      : interpolate(frame, [26, 52], [22, 0], {...clamp, easing: Easing.out(Easing.sin)});
  const drift = useDrift({amount: 12});
  const camera = {x: drift.x, y: camY + drift.y, zoom: 1};

  const kickerIn = interpolate(frame, [30, 44], [0, 1], {...clamp, easing: ease});
  const ruleDraw = interpolate(frame, [72, 92], [0, 1], {...clamp, easing: ease});
  const rulePulse = 1 + 0.06 * Math.exp(-Math.pow((frame - 124) / 9, 2));
  const outAll = interpolate(frame, [152, 168], [1, 0], {...clamp, easing: Easing.in(Easing.cubic)});
  const flash = interpolate(frame, [170, 174, 180], [0, 0.6, 0], clamp);

  return (
    <AbsoluteFill style={{backgroundColor: theme.baseDeep}}>
      <CameraProvider camera={camera}>
        <Layer ratio={FAR} blur={7}>
          <Plate src="plates/dunes.png" x={1200} y={675} width={3000} floatAmount={5} tiltAmount={0} floatSeed={1} />
        </Layer>

        <Layer ratio={BG} blur={3}>
          <Plate src="plates/orbs.png" x={700} y={400} width={700} floatAmount={18} tiltAmount={1.3} floatSeed={2} opacity={0.55} />
          <Plate src="plates/orbs.png" x={1820} y={960} width={560} floatAmount={17} tiltAmount={1.2} floatSeed={5} opacity={0.45} />
        </Layer>

        <Layer ratio={STAGE}>
          {/* a glow dome under the title: present but subordinate, cropped by the bottom edge */}
          <Plate src="plates/core.png" x={1200} y={1230} width={640} floatAmount={15} tiltAmount={1.1} floatSeed={4} opacity={0.8} />
          <Plate src="plates/reel.png" x={380} y={1080} width={480} floatAmount={16} tiltAmount={1.3} floatSeed={7} opacity={0.85} />
          <Plate src="plates/lens.png" x={2050} y={1010} width={340} floatAmount={15} tiltAmount={1.4} floatSeed={9} opacity={0.85} />
        </Layer>

        {/* FG blur also covers the 40-60px per-frame displacement of the first frames,
            which would otherwise strobe. */}
        <Layer ratio={FG} blur={14}>
          <Plate src="plates/fg.png" x={190} y={1560} anchor="bottom" width={880} floatAmount={15} tiltAmount={1.2} floatSeed={11} opacity={0.75} />
          <Plate src="plates/orbs.png" x={2320} y={280} width={880} floatAmount={17} tiltAmount={1.3} floatSeed={13} opacity={0.5} />
        </Layer>

        <Vignette />
        <Grain id="beata" />

        <Layer ratio={SCREEN}>
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: 1920,
              height: 1080,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: outAll,
            }}
          >
            {/* kicker */}
            <div
              style={{
                ...theme.type.overline,
                fontFamily: mono,
                color: theme.signalAccent,
                textTransform: 'uppercase',
                letterSpacing: '0.18em',
                opacity: kickerIn * 0.9,
                transform: `translateY(${((1 - kickerIn) * 10).toFixed(1)}px)`,
                marginBottom: 26,
              }}
            >
              {KICKER}
            </div>

            {/* the hero: each line rises out from behind its own mask */}
            {LINES.map((line, i) => {
              const at = 26 + i * 8;
              const t = interpolate(frame, [at, at + 16], [0, 1], {...clamp, easing: ease});
              return (
                <div key={line} style={{overflow: 'hidden', paddingBottom: 6}}>
                  <div
                    style={{
                      fontFamily,
                      fontSize: titleSize,
                      fontWeight: 700,
                      lineHeight: 1.02,
                      letterSpacing: '-0.015em',
                      color: theme.ink,
                      whiteSpace: 'nowrap',
                      transform: `translateY(${((1 - t) * 100).toFixed(2)}%)`,
                    }}
                  >
                    {i === LINES.length - 1 ? (
                      <>
                        {line.split(' ').slice(0, -1).join(' ')}{' '}
                        <span style={{color: theme.signalAccent}}>{line.split(' ').slice(-1)[0]}</span>
                      </>
                    ) : (
                      line
                    )}
                  </div>
                </div>
              );
            })}

            {/* rule */}
            <div
              style={{
                width: 1180 * ruleDraw,
                height: 2,
                background: theme.signalAccent,
                marginTop: 34,
                transform: `scaleY(${rulePulse.toFixed(3)})`,
                boxShadow: '0 0 16px rgba(255,162,60,0.55)',
              }}
            />

            {/* the six stages, whispered before the viewer knows what they are */}
            <div style={{display: 'flex', gap: 26, marginTop: 22}}>
              {STAGES.map((s, i) => {
                const at = 96 + i * 3;
                const o = interpolate(frame, [at, at + 10], [0, 0.5], clamp);
                return (
                  <span
                    key={s}
                    style={{
                      fontFamily: mono,
                      fontSize: 21,
                      letterSpacing: '0.12em',
                      textTransform: 'uppercase',
                      color: theme.ink,
                      opacity: frame < at ? 0 : o,
                    }}
                  >
                    {s}
                  </span>
                );
              })}
            </div>
          </div>
        </Layer>

        <AbsoluteFill style={{background: theme.signalAccent, opacity: flash, pointerEvents: 'none'}} />

        <Sfx event="whoosh_fast" at={33} />
        <Sfx event="hit" at={75} />
        <Sfx event="click" at={37} />
        <Sfx event="pop" at={100} />
        <Sfx event="transition" at={213} />
      </CameraProvider>
    </AbsoluteFill>
  );
};
