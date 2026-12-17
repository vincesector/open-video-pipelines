import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
import {CameraProvider, useDrift, usePush} from '../engine/Camera';
import {BG, FAR, FG, Layer, SCREEN, STAGE} from '../engine/Layer';
import {theme} from '../engine/theme';
import {display as fontFamily} from '../engine/fonts';
import {Plate} from '../components/Plate';
import {SlotNumber} from '../components/SlotNumber';
import {Grain, Vignette, cardSurface, mono} from '../components/sceneKit';
import {Sfx} from '../components/Sfx';

/**
 * BEAT B — OLD WAY vs NEW WAY, "The squeeze" (10s / 300f).
 *
 * THE POINT IS PRESENCE, NOT SPEED. The machine is often SLOWER in wall-clock, and
 * that is fine, because what it removes is the operator having to be there. So the
 * SAME desk appears on both halves: on the left the operator is in the chair and stays there,
 * on the right the chair is empty and the work still finishes. A "6 hours becomes 6
 * minutes" beat would be a lie.
 *
 * Spatial: one world, one camera, one seam. Both halves are authored around world
 * centre and pushed into their half by a wrapper translateX, so both receive the
 * identical 6% push. Everything that differs, differs in CONTENT: the left enters on
 * 40-frame eases and counts linearly (a grind), the right enters in 9 frames and
 * resolves with an ease-out (arrives and is done).
 *
 * Push is the only correct move here: travel, crane and diagonal all bias one half
 * of a split frame by construction, and pull widens (diluting a comparison).
 */

const DUR = 300;
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.22, 1, 0.36, 1);
const crushEase = Easing.bezier(0.7, 0, 0.3, 1);

// Example figures. Both numbers measure the operator's time at the desk, not duration.
const OLD_INVOLVEMENT = 6; // hours spent editing it by hand
const NEW_INVOLVEMENT = 0; // hours spent at the desk with the pipeline
// The pipeline's own duration is deliberately NOT a number: "runs overnight" is true
// (the speaker's own claim), needs no invented figure, and lands
// harder than a digit. Duration going UP while the operator's hours go to zero is the whole thesis.
const WALL_CLOCK_COPY = 'runs overnight · without you';

const CRUSH_START = 252;
const CRUSH_END = 288;

/** Six task bars. The old side fills them one at a time and never finishes the last. */
const BarStack: React.FC<{starts: number[]; fillFrames: number; accent: string; lastNeverCompletes?: boolean}> = ({
  starts,
  fillFrames,
  accent,
  lastNeverCompletes,
}) => {
  const frame = useCurrentFrame();
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 12}}>
      {starts.map((s, i) => {
        const isLast = i === starts.length - 1;
        const cap = isLast && lastNeverCompletes ? 0.62 : 1;
        const p = interpolate(frame, [s, s + fillFrames], [0, cap], clamp);
        return (
          <div key={i} style={{height: 14, borderRadius: 7, background: 'rgba(255,255,255,0.07)', overflow: 'hidden'}}>
            <div style={{width: `${(p * 100).toFixed(1)}%`, height: '100%', background: accent, opacity: 0.9}} />
          </div>
        );
      })}
    </div>
  );
};

export const BeatBPresence: React.FC = () => {
  const frame = useCurrentFrame();
  const zoom = usePush({amount: 0.06, durationInFrames: DUR, easeFrames: 26});
  const drift = useDrift({amount: 10});
  const camera = {x: drift.x, y: drift.y, zoom};

  // Group offsets: each half is authored around world centre and pushed into place.
  const oldOffset = interpolate(frame, [CRUSH_START, CRUSH_END], [-480, -900], {...clamp, easing: crushEase});
  const newOffset = interpolate(frame, [CRUSH_START + 4, CRUSH_END + 4], [480, 0], {...clamp, easing: crushEase});
  // Clip edges, in screen space, on an ANCESTOR of the transformed layers.
  const oldClipRight = interpolate(frame, [CRUSH_START, CRUSH_END], [50, 100], {...clamp, easing: crushEase});
  const newClipLeft = interpolate(frame, [CRUSH_START, CRUSH_END], [50, 0], {...clamp, easing: crushEase});
  const seamX = interpolate(frame, [CRUSH_START, CRUSH_END], [960, 0], {...clamp, easing: crushEase});

  // The old side resolves slowly (40f), the new side snaps (9f). Same physics, opposite feel.
  const oldIn = interpolate(frame, [16, 56], [0, 1], {...clamp, easing: Easing.inOut(Easing.sin)});
  const figureIn = interpolate(frame, [30, 70], [0, 1], {...clamp, easing: Easing.inOut(Easing.sin)});
  const newIn = interpolate(frame, [30, 39], [0, 1], {...clamp, easing: ease});
  const spillIn = interpolate(frame, [44, 62], [0, 1], clamp);
  const spillFlicker = 0.86 + 0.14 * Math.abs(Math.sin(frame * ((2 * Math.PI) / 37)));

  // The slump deepens: the figure sinks 14px into the chair over the beat. Goes through the
  // Plate's y prop, never style.transform, which would overwrite the plate's own float.
  const slump = interpolate(frame, [110, 150], [0, 14], clamp);
  // As the crush runs, the figure slides down and left out of frame: the operator leaves.
  const figureExit = interpolate(frame, [CRUSH_START, CRUSH_END], [0, 260], {...clamp, easing: crushEase});
  const figureBlur = interpolate(frame, [CRUSH_START, CRUSH_END], [0, 9], clamp);

  const seamDraw = interpolate(frame, [6, 16], [0, 1], {...clamp, easing: ease});
  const seamHot = interpolate(frame, [CRUSH_START - 2, CRUSH_START], [0, 1], clamp);
  const flash = interpolate(frame, [CRUSH_END, CRUSH_END + 4, CRUSH_END + 8], [0, 0.65, 0], clamp);

  return (
    <AbsoluteFill style={{backgroundColor: theme.baseDeep}}>
      <CameraProvider camera={camera}>
        {/* ================= OLD WAY: the operator is in the chair, and stays there ================= */}
        <AbsoluteFill style={{clipPath: `inset(0 ${(100 - oldClipRight).toFixed(2)}% 0 0)`}}>
          <div style={{position: 'absolute', inset: 0, transform: `translateX(${oldOffset.toFixed(1)}px)`}}>
            <Layer ratio={FAR}>
              {/* a dead FAR: the old way has no horizon */}
              <AbsoluteFill
                style={{background: 'radial-gradient(ellipse at 40% 60%, #1B1238 0%, #0B0719 70%)'}}
              />
            </Layer>

            <Layer ratio={BG} blur={6}>
              <Plate src="plates/room.png" x={1200} y={700} width={2600} floatAmount={6} tiltAmount={0} floatSeed={2} opacity={oldIn} />
            </Layer>

            <Layer ratio={STAGE} blur={figureBlur}>
              <Plate
                src="plates/desk.png"
                x={1200}
                y={1180}
                anchor="bottom"
                width={520}
                floatAmount={7}
                tiltAmount={0.4}
                floatSeed={4}
                opacity={oldIn}
              />
              {/* the operator. Positioned over the desk chair so the figure occupies it. */}
              <Plate
                src="plates/body.png"
                x={1055 + figureExit * -0.7}
                y={1180 + slump + figureExit}
                anchor="bottom"
                width={194}
                floatAmount={9}
                tiltAmount={0.5}
                floatSeed={6}
                opacity={figureIn}
              />
              {/* monitor spill: light, not an object */}
              <div
                style={{
                  position: 'absolute',
                  left: 1330,
                  top: 1020,
                  width: 300,
                  height: 180,
                  transform: 'translate(-50%, -50%)',
                  background: 'radial-gradient(ellipse at 50% 50%, rgba(255,162,60,0.5) 0%, rgba(130,87,196,0.18) 55%, rgba(0,0,0,0) 75%)',
                  mixBlendMode: 'screen',
                  opacity: spillIn * spillFlicker,
                }}
              />
            </Layer>

            <Layer ratio={FG} blur={13}>
              <Plate src="plates/clutter.png" x={900} y={1460} anchor="bottom" width={1000} floatAmount={14} tiltAmount={1.1} floatSeed={11} opacity={oldIn} />
            </Layer>
          </div>

          {/* OLD side pinned UI, inside the clip so it dies with its half */}
          <Layer ratio={SCREEN}>
            <div style={{position: 'absolute', left: 0, top: 120, width: 960, textAlign: 'center', opacity: interpolate(frame, [18, 34], [0, 1], clamp)}}>
              <div style={{...theme.type.overline, fontFamily, color: theme.counterAccent, textTransform: 'uppercase'}}>
                You are at the desk
              </div>
            </div>
            <div style={{position: 'absolute', left: 0, top: 175, width: 960, opacity: interpolate(frame, [40, 54], [0, 1], clamp)}}>
              <SlotNumber value={OLD_INVOLVEMENT} slots={2} from={40} to={130} fontSize={150} unit="HRS" unitColor={theme.counterAccent} />
            </div>
            <div style={{position: 'absolute', left: 270, top: 425, width: 420, opacity: interpolate(frame, [58, 74], [0, 1], clamp)}}>
              <BarStack starts={[60, 90, 120, 150, 180, 210]} fillFrames={28} accent={theme.counterAccent} lastNeverCompletes />
            </div>
          </Layer>
        </AbsoluteFill>

        {/* ================= NEW WAY: same desk, empty chair, work still happens ================= */}
        <AbsoluteFill style={{clipPath: `inset(0 0 0 ${newClipLeft.toFixed(2)}%)`}}>
          <div style={{position: 'absolute', inset: 0, transform: `translateX(${newOffset.toFixed(1)}px)`}}>
            <Layer ratio={FAR} blur={7}>
              <Plate src="plates/field.png" x={1200} y={640} width={2800} floatAmount={5} tiltAmount={0} floatSeed={1} opacity={newIn} />
            </Layer>

            <Layer ratio={BG} blur={3}>
              <Plate src="plates/orbs.png" x={1500} y={420} width={620} floatAmount={17} tiltAmount={1.2} floatSeed={5} opacity={newIn * 0.55} />
            </Layer>

            <Layer ratio={STAGE}>
              {/* the identical desk, identically placed. Nobody in the chair. */}
              <Plate
                src="plates/desk.png"
                x={1200}
                y={1180}
                anchor="bottom"
                width={520}
                floatAmount={7}
                tiltAmount={0.4}
                floatSeed={4}
                opacity={newIn}
              />
              <Plate src="plates/core.png" x={1500} y={900} width={280} floatAmount={16} tiltAmount={1.2} floatSeed={3} opacity={newIn} />
            </Layer>

            <Layer ratio={FG} blur={14}>
              <Plate src="plates/orbs.png" x={900} y={1350} width={1000} floatAmount={16} tiltAmount={1.3} floatSeed={9} opacity={newIn * 0.6} />
            </Layer>
          </div>

          <Layer ratio={SCREEN}>
            <div style={{position: 'absolute', inset: 0, transform: `translateX(${(newOffset - 480).toFixed(1)}px)`}}>
            <div style={{position: 'absolute', left: 960, top: 120, width: 960, textAlign: 'center', opacity: interpolate(frame, [30, 44], [0, 1], clamp)}}>
              <div style={{...theme.type.overline, fontFamily, color: theme.signalAccent, textTransform: 'uppercase'}}>
                You are somewhere else
              </div>
            </div>
            <div style={{position: 'absolute', left: 960, top: 175, width: 960, opacity: interpolate(frame, [150, 160], [0, 1], clamp)}}>
              <SlotNumber value={NEW_INVOLVEMENT} slots={2} from={150} to={160} fontSize={150} unit="HRS" />
            </div>
            <div style={{position: 'absolute', left: 1230, top: 425, width: 420, opacity: interpolate(frame, [148, 158], [0, 1], clamp)}}>
              <BarStack starts={[150, 152, 154, 156, 158, 160]} fillFrames={10} accent={theme.signalAccent} />
            </div>
            {/* the honest counterweight: the machine takes LONGER, and that is the point */}
            <div
              style={{
                position: 'absolute',
                left: 960,
                top: 344,
                width: 960,
                textAlign: 'center',
                opacity: interpolate(frame, [168, 184], [0, 1], clamp),
              }}
            >
              <div
                style={{
                  display: 'inline-block',
                  fontFamily: mono,
                  fontSize: 24,
                  color: theme.ink,
                  ...cardSurface('violet', true),
                  borderRadius: 8,
                  padding: '11px 18px',
                }}
              >
                {WALL_CLOCK_COPY}
              </div>
            </div>
            </div>
          </Layer>
        </AbsoluteFill>

        {/* the seam, global, outside both clips */}
        <Layer ratio={SCREEN}>
          <div
            style={{
              position: 'absolute',
              left: seamX,
              top: 0,
              width: 2 + seamHot * 2,
              height: `${(seamDraw * 100).toFixed(1)}%`,
              background: theme.signalAccent,
              opacity: 0.6 + seamHot * 0.4,
              boxShadow: `0 0 ${(18 + seamHot * 26).toFixed(0)}px rgba(255,162,60,0.5)`,
              transform: 'translateX(-50%)',
            }}
          />
        </Layer>

        <Vignette />
        <Grain id="beatb" />
        <AbsoluteFill style={{background: theme.signalAccent, opacity: flash, pointerEvents: 'none'}} />

        <Sfx event="click" at={12} />
        <Sfx event="hit" at={46} />
        <Sfx event="hit" at={90} />
        <Sfx event="hit" at={174} />
        <Sfx event="hit" at={230} />
        <Sfx event="pop" at={151} />
        <Sfx event="chime" at={153} />
        <Sfx event="riser_long" at={248} />
        <Sfx event="transition" at={CRUSH_START + 47} />
        <Sfx event="hit" at={CRUSH_END - 2 + 51} />
      </CameraProvider>
    </AbsoluteFill>
  );
};
