import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
import {CameraProvider, useDrift, useTravel} from '../engine/Camera';
import {BG, FAR, FG, Layer, SCREEN, STAGE} from '../engine/Layer';
import {theme} from '../engine/theme';
import {display as fontFamily} from '../engine/fonts';
import {Plate} from '../components/Plate';
import {Chip, Grain, SceneTitle, Vignette, cardSurface, mono} from '../components/sceneKit';
import {Sfx} from '../components/Sfx';

/**
 * BEAT C — SKILL RACK, "The shelf" (8s / 240f).
 *
 * The intelligence is packaged: six modules that live on a shelf, not prompts typed
 * fresh each time. Reusability is the claim, so the beat shows a THING that persists.
 *
 * Spatial signature: the only RIGHT-TO-LEFT move in the video. Scanning against
 * reading order makes it feel like inventory rather than progress.
 *
 * Art vs code split, explicitly: the chassis is an object so it is generated; the
 * modules are UI containers so they are code, which also keeps their labels editable
 * and their slotting frame-accurate.
 */

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.22, 1, 0.36, 1);

// Bay centres as fractions of the rack plate (3 across, 2 down), measured off the asset.
const BAYS = [
  {x: 0.163, y: 0.235},
  {x: 0.5, y: 0.235},
  {x: 0.837, y: 0.235},
  {x: 0.163, y: 0.744},
  {x: 0.5, y: 0.744},
  {x: 0.837, y: 0.744},
];

const MODULES = [
  {label: 'STORYBOARD', at: 20},
  {label: 'IMAGEGEN PROMPTS', at: 34},
  {label: 'VOICE CONFIG', at: 48},
  {label: 'TIMING', at: 92},
  {label: 'ASSEMBLY', at: 106},
  {label: 'QA RULES', at: 126},
];

const EJECT = 1; // module 2, IMAGEGEN PROMPTS
const EJECT_AT = 150;
const FLIP_AT = 168;
const FLIP_BACK = 200;
const RESLOT = 216;

const SNIPPET = ['"studio mic, chroma green"', 'flat editorial illustration', 'deep indigo + amber glow'];

/** The six module cards, registered into the rack plate's bays. */
const Modules: React.FC = () => {
  const frame = useCurrentFrame();

  return (
    <>
      {MODULES.map((m, i) => {
        if (frame < m.at) return null;
        const slot = interpolate(frame, [m.at, m.at + 18], [0, 1], {...clamp, easing: ease});
        const isEject = i === EJECT;

        // eject toward the lens, flip to show the prompt, flip back, re-slot
        const eject = isEject ? interpolate(frame, [EJECT_AT, EJECT_AT + 18], [0, 1], {...clamp, easing: ease}) : 0;
        const reslot = isEject ? interpolate(frame, [RESLOT, RESLOT + 12], [0, 1], {...clamp, easing: ease}) : 0;
        const out = eject * (1 - reslot);
        const flipA = isEject ? interpolate(frame, [FLIP_AT, FLIP_AT + 16], [0, 180], {...clamp, easing: ease}) : 0;
        const flipB = isEject ? interpolate(frame, [FLIP_BACK, FLIP_BACK + 16], [0, -180], {...clamp, easing: ease}) : 0;
        const rot = flipA + flipB;

        const bay = BAYS[i];
        // cards fly in from off-frame right and settle at exact rest
        const fromX = interpolate(slot, [0, 1], [46, 0]);
        const lit = slot * (isEject && out > 0.35 ? 1 : 1);

        return (
          <div
            key={m.label}
            style={{
              position: 'absolute',
              left: `${bay.x * 100}%`,
              top: `${bay.y * 100}%`,
              width: '29%',
              height: '31%',
              transform: `translate(-50%, -50%) translate(${fromX.toFixed(1)}%, ${(-out * 16).toFixed(1)}%) scale(${(1 + out * 0.3).toFixed(3)})`,
              opacity: slot,
              perspective: 1400,
              zIndex: isEject && out > 0 ? 5 : 1,
            }}
          >
            <div
              style={{
                position: 'relative',
                height: '100%',
                transformStyle: 'preserve-3d',
                transform: `rotateY(${rot.toFixed(2)}deg)`,
              }}
            >
              {/* front face: the label */}
              <div
                style={{
                  backfaceVisibility: 'hidden',
                  borderRadius: 6,
                  border: `1px solid ${theme.structure3}`,
                  borderLeft: `3px solid ${theme.signalAccent}`,
                  ...cardSurface('violet'),
                  padding: '18px 16px',
                  height: '100%',
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                  opacity: lit,
                }}
              >
                <span style={{fontFamily: mono, fontSize: 22, letterSpacing: '0.04em', color: theme.ink, lineHeight: 1.3}}>
                  {m.label}
                </span>
              </div>
              {/* back face: the actual prompt this project uses */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  backfaceVisibility: 'hidden',
                  transform: 'rotateY(180deg)',
                  borderRadius: 6,
                  border: `1px solid ${theme.signalAccent}`,
                  ...cardSurface('amber'),
                  padding: '16px 18px',
                  boxSizing: 'border-box',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  gap: 9,
                }}
              >
                {SNIPPET.map((line, k) => (
                  <div
                    key={line}
                    style={{
                      fontFamily: mono,
                      fontSize: 17,
                      lineHeight: 1.35,
                      color: k === 0 ? theme.signalAccent : theme.ink,
                      opacity: k === 0 ? 1 : 0.78,
                    }}
                  >
                    {line}
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })}
    </>
  );
};

export const BeatCSkillRack: React.FC = () => {
  const frame = useCurrentFrame();
  const camX = useTravel([190, -190], {hopDurationInFrames: 48, holdDurationInFrames: 78});
  const drift = useDrift({amount: 13});
  const camera = {x: camX + drift.x, y: drift.y, zoom: 1};

  // the bus line connecting all six, drawn once they are all home
  const bus = interpolate(frame, [126, 148], [0, 1], {...clamp, easing: ease});
  const busPulse = 1 + 0.5 * Math.exp(-Math.pow((frame - 224) / 7, 2));

  return (
    <AbsoluteFill style={{backgroundColor: theme.baseDeep}}>
      <CameraProvider camera={camera}>
        <Layer ratio={FAR} blur={8}>
          {/* the same workspace as Beat B's old side, now lit warm: the room did not change, the tooling did */}
          <Plate src="plates/room.png" x={1200} y={700} width={2600} floatAmount={5} tiltAmount={0} floatSeed={2} />
        </Layer>

        <Layer ratio={BG} blur={3}>
          <Plate src="plates/core.png" x={1750} y={380} width={380} floatAmount={17} tiltAmount={1.2} floatSeed={3} />
          <Plate src="plates/orbs.png" x={560} y={1000} width={620} floatAmount={18} tiltAmount={1.3} floatSeed={5} opacity={0.5} />
        </Layer>

        <Layer ratio={STAGE}>
          {/* the rack hosts registered UI, so it barely floats and never tilts */}
          <Plate src="plates/rack.png" x={1200} y={690} width={1330} floatAmount={3} tiltAmount={0} floatSeed={7}>
            <Modules />
            {/* bus line along the chassis, connecting all six */}
            <div
              style={{
                position: 'absolute',
                left: '6%',
                bottom: '2%',
                width: `${(88 * bus).toFixed(1)}%`,
                height: 2,
                background: theme.signalAccent,
                opacity: 0.85,
                transform: `scaleY(${busPulse.toFixed(2)})`,
                boxShadow: `0 0 12px rgba(255,162,60,0.6)`,
              }}
            />
          </Plate>
          <Plate src="plates/script.png" x={300} y={1050} width={320} floatAmount={16} tiltAmount={1.4} floatSeed={9} />
          <Plate src="plates/lens.png" x={2060} y={1080} width={340} floatAmount={15} tiltAmount={1.3} floatSeed={11} />
        </Layer>

        <Layer ratio={FG} blur={12}>
          <Plate src="plates/clutter.png" x={380} y={1500} anchor="bottom" width={1000} floatAmount={14} tiltAmount={1.1} floatSeed={13} />
          <Plate src="plates/orbs.png" x={2500} y={500} width={900} floatAmount={16} tiltAmount={1.3} floatSeed={15} opacity={0.6} />
        </Layer>

        <Vignette />
        <Grain id="beatc" />

        <Layer ratio={SCREEN}>
          <SceneTitle stage="Reusable" title="Skills" end={70} />
          <Chip start={20} end={90} x={theme.safeArea.left} y={theme.safeArea.top + 150} accent>
            load(skills/)
          </Chip>
          <Chip start={228} x={theme.safeArea.left} y={930} accent>
            skills/ · 6 modules
          </Chip>
        </Layer>

        <Sfx event="click" at={26} />
        {MODULES.map((m) => (
          <Sfx key={m.label} event="click" at={m.at + 18 + 2} />
        ))}
        <Sfx event="whoosh" at={117} />
        <Sfx event="chime" at={160} />
        <Sfx event="click" at={FLIP_AT + 3} />
        <Sfx event="click" at={FLIP_BACK + 3} />
        <Sfx event="number_land" at={RESLOT + 8 + 5} />
        <Sfx event="chime" at={234} />
      </CameraProvider>
    </AbsoluteFill>
  );
};
