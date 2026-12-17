import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
import {CameraProvider, useDrift} from '../engine/Camera';
import {BG, FAR, FG, Layer, SCREEN, STAGE} from '../engine/Layer';
import {theme} from '../engine/theme';
import {display as fontFamily} from '../engine/fonts';
import {Plate} from '../components/Plate';
import {SlotNumber} from '../components/SlotNumber';
import {Grain, Vignette} from '../components/sceneKit';
import {Sfx} from '../components/Sfx';

/**
 * BEAT E — THE STAT, "The lift" (5s / 150f).
 *
 * The camera lifts 280px while the number does not move at all. Everything else slides
 * down past a figure that is pinned, tabular and absolutely still: motion everywhere
 * except the one thing you are meant to read. Directly inverts Beat D, which just
 * spent eight seconds descending.
 *
 * PLACEHOLDERS: the value and its label are the creator's call and are not invented
 * here. Note a "time saved" metric would contradict a position where the win is
 * freed attention, not saved time, so this should measure output, not duration.
 */

// Example figures: 12 built compositions totalling 2:16, none of them edited by hand.
// Replace with facts that are true and verifiable for your video.
const VALUE = 12;
const SLOTS = 2;
const LABEL = 'animations · 0 hours editing';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.22, 1, 0.36, 1);

const ROLLOVERS = [30, 42, 54, 66, 78];

/** Concentric rings. Fired at two depths so a rollover reads as an event in space. */
const Ring: React.FC<{at: number; size: number; thickness: number; opacity: number; dur: number}> = ({
  at,
  size,
  thickness,
  opacity,
  dur,
}) => {
  const frame = useCurrentFrame();
  if (frame < at || frame > at + dur) return null;
  const t = interpolate(frame, [at, at + dur], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const d = size * t;
  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        top: '50%',
        width: d,
        height: d,
        marginLeft: -d / 2,
        marginTop: -d / 2,
        borderRadius: '50%',
        border: `${thickness}px solid ${theme.signalAccent}`,
        opacity: (1 - t) * opacity,
      }}
    />
  );
};

export const BeatEStat: React.FC = () => {
  const frame = useCurrentFrame();

  // one unbroken slow lift, no stations
  const camY = interpolate(frame, [0, 149], [140, -140], {...clamp, easing: Easing.inOut(Easing.sin)});
  const drift = useDrift({amount: 9});
  const camera = {x: drift.x, y: camY + drift.y, zoom: 1};

  const ruleDraw = interpolate(frame, [60, 84], [0, 1], {...clamp, easing: ease});
  const ruleLock = interpolate(frame, [84, 92], [0.7, 1], clamp);
  const ruleOut = interpolate(frame, [138, 148], [1, 0], {...clamp, easing: Easing.in(Easing.cubic)});
  const labelIn = interpolate(frame, [88, 104], [0, 1], {...clamp, easing: ease});
  const flash = interpolate(frame, [142, 146, 150], [0, 0.6, 0], clamp);

  return (
    <AbsoluteFill style={{backgroundColor: theme.baseDeep}}>
      <CameraProvider camera={camera}>
        <Layer ratio={FAR} blur={5}>
          <Plate src="plates/field.png" x={1200} y={620} width={2600} floatAmount={5} tiltAmount={0} floatSeed={1} />
        </Layer>

        <Layer ratio={BG} blur={3}>
          <Plate src="plates/orbs.png" x={620} y={900} width={700} floatAmount={18} tiltAmount={1.3} floatSeed={3} opacity={0.5} />
          <Plate src="plates/orbs.png" x={1850} y={460} width={560} floatAmount={17} tiltAmount={1.2} floatSeed={6} opacity={0.45} />
        </Layer>

        <Layer ratio={STAGE}>
          {/* the thing that produced the number, sinking out and leaving the frame to it */}
          <Plate src="plates/core.png" x={1200} y={1180} width={620} floatAmount={15} tiltAmount={1.1} floatSeed={8} opacity={0.7} />
          {/* world rings: huge and slow, sliding down with the world, which is what makes the lift legible */}
          <div style={{position: 'absolute', left: 1200, top: 1180, width: 0, height: 0}}>
            {ROLLOVERS.map((at) => (
              <Ring key={`w${at}`} at={at + 4} size={2600} thickness={1} opacity={0.28} dur={70} />
            ))}
            <Ring at={88} size={2600} thickness={1} opacity={0.3} dur={70} />
          </div>
        </Layer>

        <Layer ratio={FG} blur={14}>
          <Plate src="plates/fg.png" x={300} y={1450} anchor="bottom" width={1000} floatAmount={15} tiltAmount={1.2} floatSeed={11} />
          <Plate src="plates/orbs.png" x={2150} y={-100} width={900} floatAmount={16} tiltAmount={1.3} floatSeed={13} opacity={0.55} />
        </Layer>

        <Vignette />
        <Grain id="beate" />

        <Layer ratio={SCREEN}>
          {/* screen rings: tight and sharp, at the number's own depth */}
          <div style={{position: 'absolute', left: 960, top: 470, width: 0, height: 0}}>
            {ROLLOVERS.map((at) => (
              <Ring key={`s${at}`} at={at} size={1400} thickness={2} opacity={0.5} dur={40} />
            ))}
            <Ring at={84} size={2200} thickness={3} opacity={0.6} dur={50} />
          </div>

          {/* the number does not move one pixel */}
          <div style={{position: 'absolute', left: 0, top: 470, width: 1920, transform: 'translateY(-50%)'}}>
            <SlotNumber value={VALUE} slots={SLOTS} from={24} to={84} fontSize={380} />
          </div>

          {/* baseline rule */}
          <div
            style={{
              position: 'absolute',
              left: 960,
              top: 620,
              width: 1180 * ruleDraw * ruleOut,
              height: 3,
              background: theme.signalAccent,
              opacity: ruleLock,
              transform: 'translateX(-50%)',
              boxShadow: `0 0 18px rgba(255,162,60,0.5)`,
            }}
          />

          {/* fixed-height label box so a one-word or three-word label never moves the number */}
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 662,
              width: 1920,
              height: 44,
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              opacity: labelIn * ruleOut,
            }}
          >
            <span
              style={{
                ...theme.type.overline,
                fontFamily,
                color: theme.ink,
                textTransform: 'uppercase',
                opacity: 0.9,
              }}
            >
              {LABEL}
            </span>
          </div>
        </Layer>

        <AbsoluteFill style={{background: theme.signalAccent, opacity: flash, pointerEvents: 'none'}} />

        <Sfx event="riser_long" at={66} />
        {ROLLOVERS.map((at) => (
          <Sfx key={at} event="click" at={at} />
        ))}
        <Sfx event="hit" at={135} />
        <Sfx event="chime" at={97} />
        <Sfx event="transition" at={154} />
      </CameraProvider>
    </AbsoluteFill>
  );
};
