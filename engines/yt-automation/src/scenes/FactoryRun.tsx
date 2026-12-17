import React from 'react';
import {AbsoluteFill, interpolate, Easing, useCurrentFrame} from 'remotion';
import {CameraProvider, useDrift, useTravel} from '../engine/Camera';
import {BG, FAR, FG, Layer, SCREEN, STAGE} from '../engine/Layer';
import {theme} from '../engine/theme';
import {display as fontFamily} from '../engine/fonts';
import {cardSurface} from '../components/sceneKit';
import {Plate} from '../components/Plate';
import {TextIn} from '../components/TextIn';
import {Sfx} from '../components/Sfx';

/**
 * SCENE — "The Factory Run" (opening beat, 12s @30fps).
 *
 * One lateral camera travel past three stations: the script you write, the AI
 * that generates, the code that assembles. Proves the whole engine: generated
 * plates at four depths, real parallax, always-on drift, and code-drawn UI
 * registered onto a generated monitor's deliberately-blank screen.
 *
 * World geometry: a world point P at parallax ratio r sits at screen x
 * (P - r*C - 240). Stations are 900px apart so each hop is inside spec.
 */

const STATIONS = [0, 900, 1800];
const HOLD = 90;
const HOP = 42;

// Monitor screen rect, measured off the generated plate (dark region bbox),
// inset slightly so the UI never overlaps the bezel.
const SCREEN_RECT = {left: '3.5%', top: '5.5%', width: '92.5%', height: '66.5%'};

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.22, 1, 0.36, 1);

/** The timeline UI drawn onto the monitor's blank screen. Code does UI; the monitor itself is generated art. */
const TimelineUI: React.FC = () => {
  const frame = useCurrentFrame();

  const clips = [
    {track: 0, left: 2, width: 26, color: theme.structure3, at: 272},
    {track: 0, left: 30, width: 34, color: theme.structure3, at: 276},
    {track: 0, left: 66, width: 30, color: theme.structure3, at: 280},
    {track: 1, left: 6, width: 40, color: theme.signalAccent, at: 284},
    {track: 1, left: 48, width: 44, color: theme.signalAccent, at: 288},
    {track: 2, left: 2, width: 94, color: theme.counterAccent, at: 292},
  ];

  const playhead = interpolate(frame, [300, 356], [4, 94], {...clamp, easing: Easing.linear});
  const playheadOpacity = interpolate(frame, [296, 304], [0, 1], clamp);

  return (
    <div style={{position: 'absolute', ...SCREEN_RECT, display: 'flex', flexDirection: 'column', gap: '4%'}}>
      {/* preview pane — an abstract luminous block standing in for the video, not an illustrated object */}
      <div
        style={{
          flex: '0 0 52%',
          borderRadius: 6,
          background: `linear-gradient(120deg, ${theme.structure1} 0%, ${theme.counterAccent} 55%, ${theme.signalAccent} 100%)`,
          opacity: interpolate(frame, [266, 280], [0, 0.92], clamp),
        }}
      />
      {/* timeline tracks */}
      <div style={{flex: 1, display: 'flex', flexDirection: 'column', gap: '6%', position: 'relative'}}>
        {[0, 1, 2].map((t) => (
          <div key={t} style={{flex: 1, borderRadius: 4, background: 'rgba(255,255,255,0.06)', position: 'relative'}}>
            {clips
              .filter((c) => c.track === t)
              .map((c, i) => {
                const grow = interpolate(frame, [c.at, c.at + 14], [0, 1], {...clamp, easing: ease});
                return (
                  <div
                    key={i}
                    style={{
                      position: 'absolute',
                      left: `${c.left}%`,
                      top: '12%',
                      height: '76%',
                      width: `${c.width * grow}%`,
                      borderRadius: 4,
                      background: c.color,
                      opacity: 0.9,
                    }}
                  />
                );
              })}
          </div>
        ))}
        <div
          style={{
            position: 'absolute',
            left: `${playhead}%`,
            top: '-6%',
            width: 3,
            height: '112%',
            background: theme.ink,
            opacity: playheadOpacity * 0.9,
          }}
        />
      </div>
    </div>
  );
};

/**
 * Bottom-left station caption. Rides a scrim so it stays readable over foreground art.
 *
 * `steps` lists the real pipeline stages this phase contains — the overview is a MAP of a
 * 6-stage pipeline, not a 3-step one, and it has to say so. Each chip gets its own beat later.
 */
const StationLabel: React.FC<{
  index: string;
  title: string;
  steps: string[];
  start: number;
  end?: number;
}> = ({index, title, steps, start, end}) => (
  <TextIn
    startFrame={start}
    endFrame={end}
    style={{
      position: 'absolute',
      left: theme.safeArea.left,
      bottom: 132,
      padding: '18px 28px 22px',
      borderRadius: 8,
      ...cardSurface('violet'),
      backdropFilter: 'blur(6px)',
    }}
  >
    <div
      style={{
        ...theme.type.overline,
        fontFamily,
        color: theme.signalAccent,
        textTransform: 'uppercase',
        marginBottom: 10,
      }}
    >
      {index}
    </div>
    <div style={{...theme.type.h2, fontFamily, color: theme.ink, lineHeight: 1.1}}>{title}</div>
    <div style={{display: 'flex', gap: 10, marginTop: 16}}>
      {steps.map((s) => (
        <div
          key={s}
          style={{
            ...theme.type.tick,
            fontFamily,
            color: theme.ink,
            opacity: 0.82,
            padding: '7px 14px',
            borderRadius: 4,
            border: `1px solid ${theme.structure3}`,
            ...cardSurface('violet', true),
            whiteSpace: 'nowrap',
          }}
        >
          {s}
        </div>
      ))}
    </div>
  </TextIn>
);

export const FactoryRun: React.FC = () => {
  const camX = useTravel(STATIONS, {hopDurationInFrames: HOP, holdDurationInFrames: HOLD});
  const drift = useDrift({amount: 14});

  const camera = {x: camX + drift.x, y: drift.y, zoom: 1};

  return (
    <AbsoluteFill style={{backgroundColor: theme.base}}>
      <CameraProvider camera={camera}>
        {/* L1 FAR — the environment. Barely moves. */}
        <Layer ratio={FAR}>
          {/* the backdrop stays calm and unrotated — tilting a full-bleed plate would drag its edges into frame */}
          <Plate src="plates/field.png" x={1300} y={675} width={4200} floatAmount={5} tiltAmount={0} floatSeed={1} />
        </Layer>

        {/* L2 BG — distant light forms */}
        <Layer ratio={BG}>
          <Plate src="plates/orbs.png" x={700} y={250} width={380} floatAmount={18} tiltAmount={1.4} floatSeed={2} opacity={0.75} />
          <Plate src="plates/orbs.png" x={1500} y={480} width={520} floatAmount={20} tiltAmount={1.2} floatSeed={5} opacity={0.6} />
          <Plate src="plates/orbs.png" x={2100} y={200} width={300} floatAmount={16} tiltAmount={1.5} floatSeed={8} opacity={0.7} />
          <Plate src="plates/orbs.png" x={2600} y={520} width={440} floatAmount={19} tiltAmount={1.3} floatSeed={3} opacity={0.55} />
        </Layer>

        {/* L3 STAGE — the three subjects. The camera anchors here. */}
        <Layer ratio={STAGE}>
          <Plate src="plates/script.png" x={1200} y={640} width={420} floatAmount={17} tiltAmount={1.5} floatSeed={4} />
          <Plate src="plates/core.png" x={2100} y={600} width={620} floatAmount={19} tiltAmount={1.3} floatSeed={6} />
          <Plate
            src="plates/monitor.png"
            x={3000}
            y={1000}
            width={820}
            anchor="bottom"
            floatAmount={11}
            tiltAmount={0.7}
            floatSeed={7}
          >
            <TimelineUI />
          </Plate>
        </Layer>

        {/* L4 FG — framing foliage, sweeps fastest. Sells the depth. */}
        <Layer ratio={FG}>
          <Plate
            src="plates/fg.png"
            x={390}
            y={1330}
            width={780}
            anchor="bottom"
            floatAmount={15}
            tiltAmount={1.2}
            floatSeed={9}
          />
          <Plate
            src="plates/fg.png"
            x={1900}
            y={1330}
            width={620}
            anchor="bottom"
            flip
            floatAmount={16}
            tiltAmount={1.4}
            floatSeed={11}
          />
          <Plate
            src="plates/fg.png"
            x={2900}
            y={1330}
            width={860}
            anchor="bottom"
            floatAmount={15}
            tiltAmount={1.1}
            floatSeed={13}
          />
        </Layer>

        {/* atmosphere — vignette + grain. Texture, not objects. */}
        <AbsoluteFill
          style={{
            background:
              'radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 45%, rgba(11,7,25,0.55) 100%)',
            pointerEvents: 'none',
          }}
        />
        <Grain />

        {/* L5 SCREEN — pinned. Never receives the camera. */}
        <Layer ratio={SCREEN}>
          <TextIn
            startFrame={6}
            style={{
              position: 'absolute',
              left: theme.safeArea.left,
              top: theme.safeArea.top,
            }}
          >
            <div
              style={{
                ...theme.type.overline,
                fontFamily,
                color: theme.signalAccent,
                textTransform: 'uppercase',
              }}
            >
              The pipeline
            </div>
          </TextIn>

          <StationLabel index="Phase 01" title="You write the script" steps={['storyboard']} start={18} end={122} />
          <StationLabel
            index="Phase 02"
            title="AI generates everything"
            steps={['images', 'voice', 'timing']}
            start={140}
            end={252}
          />
          <StationLabel
            index="Phase 03"
            title="Code assembles the video"
            steps={['comp', 'render', 'QA']}
            start={272}
          />
        </Layer>

        {/* SOUND. Low by design: the voiceover must always win over these. */}
        <Sfx event="transition" at={102} />
        <Sfx event="transition" at={234} />
        <Sfx event="click" at={20} />
        <Sfx event="click" at={142} />
        <Sfx event="click" at={274} />
        <Sfx event="pop" at={275} />
        <Sfx event="pop" at={287} />
        <Sfx event="pop" at={295} />
        <Sfx event="chime" at={306} />
      </CameraProvider>
    </AbsoluteFill>
  );
};

/**
 * Film grain over the whole frame.
 *
 * The seed cycles through a small set (rather than changing every frame) so the
 * noise field actually BOILS like film stock instead of sliding as one sheet —
 * a fixed set keeps Chrome's filter cache warm, so it costs almost nothing to render.
 * A slow translate on top stops the cycle from reading as a repeating loop.
 */
const GRAIN_SEEDS = 6;

const Grain: React.FC = () => {
  const frame = useCurrentFrame();
  const seed = frame % GRAIN_SEEDS;
  const tx = Math.sin(frame * 0.7) * 9;
  const ty = Math.cos(frame * 0.53) * 9;
  return (
    <AbsoluteFill style={{pointerEvents: 'none', opacity: 0.3, mixBlendMode: 'overlay'}}>
      <svg width="100%" height="100%" style={{transform: `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px)`}}>
        <filter id={`grain-${seed}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} seed={seed} stitchTiles="stitch" />
        </filter>
        <rect width="112%" height="112%" x="-6%" y="-6%" filter={`url(#grain-${seed})`} />
      </svg>
    </AbsoluteFill>
  );
};
