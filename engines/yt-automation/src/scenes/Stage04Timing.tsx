import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
import {CameraProvider, useDrift} from '../engine/Camera';
import {BG, FAR, FG, Layer, SCREEN, STAGE} from '../engine/Layer';
import {theme} from '../engine/theme';
import {display as fontFamily} from '../engine/fonts';
import {Plate} from '../components/Plate';
import {Chip, Grain, SceneTitle, Vignette, cardSurface, mono} from '../components/sceneKit';
import {Sfx} from '../components/Sfx';

/**
 * STAGE 04 — TIMING, "The punch" (16s / 480f). The money beat.
 *
 * Spatial signature: the only locked-off scene in the block. After two travelling
 * scenes the sudden stillness IS the signature; 10 seconds of restraint buys one
 * 12% punch at the moment a word's timestamp locks.
 *
 * CRITICAL: SCREEN is exempt from camera zoom, so the timing UI CANNOT be pinned
 * or the punch would do nothing to it. The whole bench UI is drawn INTO the
 * monitor plate's blank screen on STAGE, so it inherits the push. SCREEN carries
 * only the title and the in/out chips.
 */

const DUR = 480;
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.22, 1, 0.36, 1);

const WORDS = [
  {w: 'Every', t: '00:03.12'},
  {w: 'asset', t: '00:03.38'},
  {w: 'you', t: '00:03.71'},
  {w: 'just', t: '00:03.85'},
  {w: 'saw', t: '00:04.10'},
  {w: 'was', t: '00:04.42'},
  {w: 'generated', t: '00:04.86'},
];
const HERO = WORDS.length - 1;
const LOCK_START = 155;
const LOCK_STEP = 18; // last word locks at 155 + 6*18 = 263
const PUNCH_START = 300;

/** Screen rect inside the monitor plate, measured off the asset (bbox 1097x592+25+30 of 1145x826). */
const SCREEN_RECT = {left: '3.6%', top: '4.4%', width: '92.6%', height: '69%'};

/** Everything on the bench: waveform, scan beam, ruler, word chips, markers. */
const BenchUI: React.FC = () => {
  const frame = useCurrentFrame();

  const waveIn = interpolate(frame, [70, 110], [0, 1], {...clamp, easing: ease});
  const rulerIn = interpolate(frame, [104, 140], [0, 1], {...clamp, easing: ease});
  const scanX = interpolate(frame, [150, 268], [0, 100], clamp);
  const scanOn = frame >= 150 && frame <= 274;

  const BARS = 68;

  return (
    <div
      style={{
        position: 'absolute',
        ...SCREEN_RECT,
        padding: '3.4%',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        // Distribute over the full screen: left to stack from the top, the UI clustered
        // in the upper third and left most of the monitor as an empty black void.
        justifyContent: 'space-between',
      }}
    >
      {/* waveform */}
      <div style={{display: 'flex', alignItems: 'center', gap: 3, height: '30%', opacity: waveIn}}>
        {Array.from({length: BARS}).map((_, i) => {
          const amp = 0.2 + 0.8 * Math.abs(Math.sin(i * 1.83) * Math.cos(i * 0.47 + 0.6));
          const drawn = i / BARS <= interpolate(frame, [70, 118], [0, 1], clamp) ? 1 : 0;
          // the bar the scan beam is passing right now flares
          const hot = scanOn && Math.abs((i / BARS) * 100 - scanX) < 2.4;
          return (
            <div
              key={i}
              style={{
                flex: 1,
                height: `${(amp * 100).toFixed(1)}%`,
                borderRadius: 2,
                background: hot ? theme.signalAccent : theme.structure3,
                opacity: drawn * (hot ? 1 : 0.85),
              }}
            />
          );
        })}
      </div>

      {/* millisecond ruler */}
      <div style={{position: 'relative', opacity: rulerIn}}>
        <div style={{height: 1, background: theme.structure2, opacity: 0.9}} />
        <div style={{display: 'flex', justifyContent: 'space-between', marginTop: 4}}>
          {Array.from({length: 25}).map((_, i) => (
            <div key={i} style={{width: 1, height: i % 5 === 0 ? 13 : 7, background: theme.structure2, opacity: 0.8}} />
          ))}
        </div>
      </div>

      {/* the words, torn off the waveform and locked onto the ruler */}
      <div style={{display: 'flex', gap: '1.1%', alignItems: 'flex-start'}}>
        {WORDS.map((entry, i) => {
          const lockAt = LOCK_START + i * LOCK_STEP;
          const isHero = i === HERO;
          const land = interpolate(frame, [lockAt, lockAt + 12], [0, 1], {...clamp, easing: ease});
          if (frame < lockAt) return <div key={entry.w} style={{flex: isHero ? 1.9 : 1}} />;

          const flash = interpolate(frame, [lockAt + 8, lockAt + 12, lockAt + 20], [0, 1, 0], clamp);
          // after the hero locks, everything else recedes so the punch has a single target
          const dim = isHero
            ? 1
            : interpolate(frame, [272, 296], [1, 0.4], clamp);
          const heroScale = isHero ? interpolate(frame, [PUNCH_START, PUNCH_START + 16], [1, 1.3], {...clamp, easing: ease}) : 1;

          return (
            <div
              key={entry.w}
              style={{
                flex: isHero ? 1.9 : 1,
                opacity: land * dim,
                transform: `translateY(${((1 - land) * -22).toFixed(2)}px) scale(${heroScale.toFixed(3)})`,
                transformOrigin: 'center top',
              }}
            >
              <div
                style={{
                  fontFamily: mono,
                  fontSize: 30,
                  textAlign: 'center',
                  padding: '9px 4px',
                  borderRadius: 5,
                  color: isHero && frame >= 272 ? theme.baseDeep : theme.ink,
                  background:
                    isHero && frame >= 272
                      ? theme.signalAccent
                      : `rgba(255,255,255,${(0.06 + flash * 0.5).toFixed(3)})`,
                  border: `1px solid ${isHero && frame >= 272 ? theme.signalAccent : theme.structure2}`,
                  whiteSpace: 'nowrap',
                }}
              >
                {entry.w}
              </div>
              <div
                style={{
                  fontFamily: mono,
                  fontSize: isHero && frame >= PUNCH_START ? 26 : 20,
                  textAlign: 'center',
                  marginTop: 7,
                  color: isHero && frame >= 272 ? theme.signalAccent : theme.ink,
                  opacity: isHero ? 1 : 0.62,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {entry.t}
              </div>
            </div>
          );
        })}
      </div>

      {/* the payoff: three markers firing off the hero word's single tick */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          alignItems: 'flex-start',
          alignSelf: 'flex-end',
          width: '58%',
          paddingLeft: '4%',
          borderLeft: `2px solid ${
            frame >= 344 ? 'rgba(255,162,60,0.55)' : 'transparent'
          }`,
        }}
      >
        {[
          {label: 'CUT · scene_03', at: 350},
          {label: 'TEXT · pop "generated"', at: 365},
          {label: 'SFX · hit_01.wav', at: 380},
        ].map((m) => {
          const o = interpolate(frame, [m.at, m.at + 12], [0, 1], {...clamp, easing: ease});
          const out = interpolate(frame, [452, 462], [1, 0], clamp);
          const slide = interpolate(o, [0, 1], [26, 0], clamp);
          return (
            <div
              key={m.label}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                opacity: o * out,
                transform: `translateX(${slide.toFixed(1)}px)`,
              }}
            >
              <div style={{width: 46, height: 1, background: theme.signalAccent, opacity: 0.75}} />
              <div
                style={{
                  fontFamily: mono,
                  fontSize: 22,
                  color: theme.ink,
                  ...cardSurface('amber', true),
                  border: `1px solid rgba(255,162,60,0.5)`,
                  borderRadius: 4,
                  padding: '7px 13px',
                  whiteSpace: 'nowrap',
                }}
              >
                {m.label}
              </div>
            </div>
          );
        })}
      </div>

      {/* scan beam */}
      {scanOn ? (
        <div
          style={{
            position: 'absolute',
            left: `${scanX}%`,
            top: '2%',
            width: 2,
            height: '34%',
            background: theme.signalAccent,
            boxShadow: `0 0 14px ${theme.signalAccent}`,
            opacity: 0.9,
          }}
        />
      ) : null}
    </div>
  );
};

export const Stage04Timing: React.FC = () => {
  const frame = useCurrentFrame();
  // Locked off, then one hero punch. Fast attack, long settle.
  const zoom = interpolate(frame, [PUNCH_START, PUNCH_START + 45], [1, 1.12], {
    ...clamp,
    easing: Easing.bezier(0.2, 0.9, 0.3, 1),
  });
  const drift = useDrift({amount: 10});
  const camera = {x: drift.x, y: drift.y, zoom};

  // The punch racks focus deeper: the background falls away as the word arrives.
  const bgBlur = interpolate(frame, [PUNCH_START, PUNCH_START + 45], [4, 6], clamp);

  return (
    <AbsoluteFill style={{backgroundColor: theme.base}}>
      <CameraProvider camera={camera}>
        {/* FAR is a code gradient void, not a plate: it isolates the bench and gives the
            block a different far layer from the other four scenes. */}
        <Layer ratio={FAR}>
          <AbsoluteFill
            style={{
              background: `radial-gradient(ellipse at 50% 42%, ${theme.structure1} 0%, ${theme.base} 45%, ${theme.baseDeep} 100%)`,
            }}
          />
        </Layer>

        <Layer ratio={BG} blur={bgBlur}>
          <Plate src="plates/core.png" x={420} y={360} width={360} floatAmount={17} tiltAmount={1.3} floatSeed={2} />
          <Plate src="plates/orbs.png" x={2050} y={900} width={600} floatAmount={18} tiltAmount={1.2} floatSeed={5} opacity={0.55} />
        </Layer>

        <Layer ratio={STAGE}>
          {/* the monitor hosts registered UI, so it barely floats and never tilts */}
          <Plate
            src="plates/monitor.png"
            x={1200}
            y={620}
            width={1320}
            floatAmount={2}
            tiltAmount={0}
            floatSeed={7}
          >
            <BenchUI />
          </Plate>
          <Plate src="plates/lens.png" x={2010} y={950} width={340} floatAmount={14} tiltAmount={1.4} floatSeed={9} />
        </Layer>

        <Layer ratio={FG} blur={10}>
          <Plate src="plates/reel.png" x={150} y={1300} width={800} anchor="bottom" floatAmount={15} tiltAmount={1.2} floatSeed={11} />
        </Layer>

        <Vignette />
        <Grain id="s04" />

        <Layer ratio={SCREEN}>
          <SceneTitle stage="Stage 04" title="Timing" end={70} />
          <Chip start={30} end={95} x={theme.safeArea.left} y={theme.safeArea.top + 150} accent>
            stt.transcribe(voiceover.wav, words=true)
          </Chip>
          <Chip start={430} x={theme.safeArea.left} y={930} accent>
            timing.json
          </Chip>
        </Layer>

        {/* SOUND. Low by design: the voiceover must always win over these. */}
        <Sfx event="click" at={36} />
        <Sfx event="riser" at={249} />
        {WORDS.map((w, i) => (
          <Sfx key={w.w} event="click" at={LOCK_START + i * LOCK_STEP + 8} />
        ))}
        <Sfx event="hit" at={PUNCH_START + 51} />
        <Sfx event="chime" at={357} />
        <Sfx event="chime" at={372} />
        <Sfx event="chime" at={387} />
      </CameraProvider>
    </AbsoluteFill>
  );
};
