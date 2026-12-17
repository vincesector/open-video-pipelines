import React from 'react';
import {AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame} from 'remotion';
import {CameraProvider, useCrane, useDrift, useTravel} from '../engine/Camera';
import {BG, FAR, FG, Layer, SCREEN, STAGE} from '../engine/Layer';
import {theme} from '../engine/theme';
import {display as fontFamily} from '../engine/fonts';
import {Plate} from '../components/Plate';
import {Chip, Grain, SceneTitle, Vignette, cardSurface, mono} from '../components/sceneKit';
import {Sfx} from '../components/Sfx';

/**
 * STAGE 05 — ASSEMBLY, "The staircase" (15s / 450f).
 *
 * Spatial signature: a staircase of build landings rising up-right. The camera
 * climbs one landing per phase, so building the edit reads as ascent. Deliberate
 * rhyme against Stage 02: assets fall INTO the pipeline, the edit climbs OUT.
 *
 * Inactive landings sit dimmed with dark screens and ignite on arrival.
 */

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.22, 1, 0.36, 1);

const HOP = 45;
const HOLD = 150; // S0 holds f0-149, hop 150-194, S1 holds to 319, hop 320-364, S2 to 449

const SCREEN_RECT = {left: '3.6%', top: '4.4%', width: '92.6%', height: '69%'};

const LINES = [
  {code: '<Background src="field.png" />', from: 60, to: 100, station: 0},
  {code: '<Cutout src="mic.png" wiggle={2} />', from: 105, to: 148, station: 0},
  {code: '<Caption at={4.86}>generated</Caption>', from: 195, to: 243, station: 1},
  {code: '<Annotate shape="circle" target="mic" />', from: 245, to: 295, station: 1},
  {code: '<Track src="voiceover.wav" />', from: 365, to: 398, station: 2},
];

/** A code panel that types its lines. Typing is character-count driven, no cursor jitter. */
const CodePanel: React.FC<{station: number; active: boolean}> = ({station, active}) => {
  const frame = useCurrentFrame();
  const lines = LINES.filter((l) => l.station === station);

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: 760,
        height: 520,
        transform: 'translate(-50%, -50%)',
        borderRadius: 12,
        border: `1px solid ${active ? theme.structure3 : theme.structure1}`,
        ...cardSurface('violet'),
        padding: '34px 30px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 22,
      }}
    >
      <div style={{fontFamily: mono, fontSize: 19, color: theme.signalAccent, opacity: 0.85, letterSpacing: '0.06em'}}>
        timeline.tsx
      </div>
      {lines.map((l) => {
        if (frame < l.from) return <div key={l.code} style={{height: 34}} />;
        const chars = Math.round(interpolate(frame, [l.from, l.to], [0, l.code.length], clamp));
        const typing = frame < l.to;
        return (
          <div
            key={l.code}
            style={{
              fontFamily: mono,
              fontSize: 26,
              color: theme.ink,
              lineHeight: 1.35,
              wordBreak: 'break-all',
            }}
          >
            {l.code.slice(0, chars)}
            {typing ? <span style={{color: theme.signalAccent}}>|</span> : null}
          </div>
        );
      })}
    </div>
  );
};

/**
 * The preview inside a monitor: the video being assembled is this video's own material,
 * so each typed line causes a visible change here.
 */
const Preview: React.FC<{station: number}> = ({station}) => {
  const frame = useCurrentFrame();

  const bgIn = interpolate(frame, [88, 112], [0, 1], clamp);
  const cutoutIn = interpolate(frame, [132, 156], [0, 1], {...clamp, easing: ease});
  const capIn = interpolate(frame, [230, 250], [0, 1], {...clamp, easing: ease});
  const circle = interpolate(frame, [282, 316], [0, 1], {...clamp, easing: ease});
  const trackIn = interpolate(frame, [388, 408], [0, 1], {...clamp, easing: ease});
  const playhead = interpolate(frame, [400, 440], [3, 96], clamp);

  // stations 0 and 1 show the build so far; station 2 also runs the playhead
  const showCutout = station >= 0 ? cutoutIn : 0;
  const wiggle = Math.sin(frame * 0.14) * 2.2;

  return (
    <div style={{position: 'absolute', ...SCREEN_RECT, overflow: 'hidden', borderRadius: 4}}>
      {/* background layer of the reel being built */}
      <AbsoluteFill style={{opacity: bgIn}}>
        <Img src={staticFile('plates/field.png')} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
      </AbsoluteFill>

      {/* the cutout */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '54%',
          width: '30%',
          transform: `translate(-50%, -50%) rotate(${wiggle.toFixed(2)}deg)`,
          opacity: showCutout,
        }}
      >
        <Img src={staticFile('plates/mic.png')} style={{width: '100%', display: 'block'}} />
      </div>

      {/* the annotation circle drawn around the cutout */}
      <svg style={{position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: circle > 0 ? 1 : 0}} viewBox="0 0 100 100" preserveAspectRatio="none">
        <ellipse
          cx="50"
          cy="54"
          rx="22"
          ry="34"
          fill="none"
          stroke={theme.signalAccent}
          strokeWidth="0.7"
          strokeDasharray="220"
          strokeDashoffset={220 - circle * 220}
        />
      </svg>

      {/* the caption, popping on its timestamp */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          bottom: '14%',
          transform: `translateX(-50%) scale(${(0.86 + capIn * 0.14).toFixed(3)})`,
          opacity: capIn,
          fontFamily,
          fontWeight: 700,
          fontSize: 30,
          color: theme.baseDeep,
          background: theme.signalAccent,
          padding: '6px 16px',
          borderRadius: 5,
          whiteSpace: 'nowrap',
        }}
      >
        generated
      </div>

      {/* the audio track sliding in under the preview */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: '16%',
          ...cardSurface('violet'),
          display: 'flex',
          alignItems: 'center',
          gap: 3,
          padding: '0 10px',
          opacity: trackIn,
          transform: `translateY(${((1 - trackIn) * 40).toFixed(1)}px)`,
        }}
      >
        {Array.from({length: 54}).map((_, i) => (
          <div
            key={i}
            style={{
              flex: 1,
              height: `${(20 + 62 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.5))).toFixed(0)}%`,
              background: theme.structure3,
              borderRadius: 1,
              opacity: 0.85,
            }}
          />
        ))}
      </div>

      {station === 2 && frame >= 400 ? (
        <div style={{position: 'absolute', left: `${playhead}%`, top: 0, bottom: 0, width: 2, background: theme.ink, opacity: 0.9}} />
      ) : null}
    </div>
  );
};

/** One landing: code panel plus its preview monitor. Ignites when the camera arrives. */
const Landing: React.FC<{
  station: number;
  codeX: number;
  codeY: number;
  monX: number;
  monY: number;
  arriveAt: number;
  leaveAt?: number;
}> = ({station, codeX, codeY, monX, monY, arriveAt, leaveAt}) => {
  const frame = useCurrentFrame();
  // Dim before arrival AND after departure. Left fully lit on the way out, a finished
  // landing keeps competing with the active one and the frame reads as clutter.
  const arrive = interpolate(frame, [arriveAt, arriveAt + 24], [0.4, 1], clamp);
  const depart = leaveAt === undefined ? 1 : interpolate(frame, [leaveAt, leaveAt + 34], [1, 0.34], clamp);
  const lit = Math.min(arrive, depart);
  const active = frame >= arriveAt;

  return (
    <div style={{opacity: lit}}>
      <div style={{position: 'absolute', left: codeX, top: codeY}}>
        <CodePanel station={station} active={active} />
      </div>
      <Plate
        src="plates/monitor.png"
        x={monX}
        y={monY}
        width={640}
        floatAmount={2}
        tiltAmount={0}
        floatSeed={station + 3}
      >
        {active ? <Preview station={station} /> : null}
      </Plate>
    </div>
  );
};

export const Stage05Assembly: React.FC = () => {
  const frame = useCurrentFrame();
  const camX = useTravel([-560, 0, 560], {hopDurationInFrames: HOP, holdDurationInFrames: HOLD});
  const camY = useCrane([260, 0, -260], {hopDurationInFrames: HOP, holdDurationInFrames: HOLD});
  const drift = useDrift({amount: 13});
  const camera = {x: camX + drift.x, y: camY + drift.y, zoom: 1};

  const statuses = [
    {label: '+ field.png', at: 100},
    {label: '+ mic.png', at: 148},
    {label: '+ caption @ 4.86s', at: 243},
    {label: '+ circle', at: 295},
    {label: '+ voiceover.wav', at: 398},
  ];

  return (
    <AbsoluteFill style={{backgroundColor: theme.base}}>
      <CameraProvider camera={camera}>
        <Layer ratio={FAR} blur={6}>
          <Plate src="plates/dunes.png" x={1200} y={675} width={3000} floatAmount={5} tiltAmount={0} floatSeed={1} />
        </Layer>

        <Layer ratio={BG} blur={3}>
          <Plate src="plates/core.png" x={680} y={880} width={380} floatAmount={17} tiltAmount={1.3} floatSeed={2} />
          <Plate src="plates/orbs.png" x={1180} y={650} width={550} floatAmount={18} tiltAmount={1.2} floatSeed={5} opacity={0.55} />
          <Plate src="plates/orbs.png" x={1850} y={320} width={650} floatAmount={19} tiltAmount={1.1} floatSeed={8} opacity={0.5} />
        </Layer>

        <Layer ratio={STAGE}>
          <Landing station={0} codeX={390} codeY={935} monX={950} monY={960} arriveAt={0} leaveAt={150} />
          <Landing station={1} codeX={950} codeY={675} monX={1520} monY={700} arriveAt={195} leaveAt={320} />
          <Landing station={2} codeX={1510} codeY={415} monX={2080} monY={440} arriveAt={365} />
        </Layer>

        <Layer ratio={FG} blur={11}>
          <Plate src="plates/fg.png" x={130} y={1760} width={620} anchor="bottom" floatAmount={15} tiltAmount={1.2} floatSeed={9} opacity={0.8} />
          <Plate src="plates/orbs.png" x={2450} y={800} width={900} floatAmount={17} tiltAmount={1.3} floatSeed={11} opacity={0.65} />
          <Plate src="plates/reel.png" x={3300} y={100} width={700} floatAmount={16} tiltAmount={1.4} floatSeed={13} />
        </Layer>

        <Vignette />
        <Grain id="s05" />

        <Layer ratio={SCREEN}>
          <SceneTitle stage="Stage 05" title="Assembly" end={70} />
          <Chip start={25} end={90} x={theme.safeArea.left} y={theme.safeArea.top + 150} accent>
            compose(timeline.tsx)
          </Chip>

          {/* status stack: what the code has added so far */}
          <div style={{position: 'absolute', right: theme.safeArea.right, top: 200, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-end'}}>
            {statuses.map((s) => {
              const o = interpolate(frame, [s.at, s.at + 12], [0, 1], {...clamp, easing: ease});
              const out = interpolate(frame, [438, 448], [1, 0], clamp);
              return (
                <div
                  key={s.label}
                  style={{
                    opacity: o * out,
                    transform: `translateX(${((1 - o) * 22).toFixed(1)}px)`,
                    fontFamily: mono,
                    fontSize: 22,
                    color: theme.ink,
                    ...cardSurface('violet'),
                    border: `1px solid ${theme.structure1}`,
                    borderRadius: 4,
                    padding: '8px 14px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {s.label}
                </div>
              );
            })}
          </div>

          <Chip start={435} x={theme.safeArea.left} y={930} accent>
            timeline.tsx · saved
          </Chip>
        </Layer>

        {/* SOUND. Low by design: the voiceover must always win over these. */}
        <Sfx event="click" at={31} />
        {LINES.map((l) => (
          <Sfx key={l.code} event="click" at={l.from + 4} />
        ))}
        <Sfx event="pop" at={92} />
        <Sfx event="pop" at={136} />
        <Sfx event="pop" at={234} />
        <Sfx event="pop" at={286} />
        <Sfx event="whoosh" at={155} />
        <Sfx event="whoosh" at={325} />
        <Sfx event="hit" at={390} />
        <Sfx event="chime" at={441} />
      </CameraProvider>
    </AbsoluteFill>
  );
};
