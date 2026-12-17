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
 * BEAT D — THE ONE COMMAND, "The scroll" (8s / 240f).
 *
 * Everything just watched was one line typed once.
 *
 * THE CAMERA IS THE SCROLLBAR. The terminal is a code card on STAGE, taller than the
 * frame, and it never scrolls internally: the camera descends 320px through it, which
 * is what carries the command up and out and brings the output path into frame.
 *
 * Why not SCREEN: SCREEN is exempt from camera transform, so a pinned terminal would
 * make the move invisible and the beat would be a static rectangle for eight seconds.
 * Why not the monitor plate: its usable screen rect is far too short for a command,
 * six rows and an output path without shrinking the type past legibility.
 * Why not a monitor at all: the beat is about a command, not a computer.
 */

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.22, 1, 0.36, 1);

const COMMAND = '$ make video script.md'; // capped at 34 chars so the mono size never changes
const ROWS = ['storyboard', 'images', 'voice', 'timing', 'assembly', 'render + qa'];

export const BeatDOneCommand: React.FC = () => {
  const frame = useCurrentFrame();

  // one continuous ramp, no stations: computed inline because useCrane cannot express it
  const camY = interpolate(frame, [60, 200], [-120, 120], {
    ...clamp,
    easing: Easing.bezier(0.45, 0, 0.25, 1),
  });
  const drift = useDrift({amount: 11});
  const camera = {x: drift.x, y: camY + drift.y, zoom: 1};

  const borderDraw = interpolate(frame, [0, 14], [0, 1], {...clamp, easing: ease});
  const scan = interpolate(frame, [8, 30], [0, 100], clamp);
  const typed = Math.round(interpolate(frame, [30, 78], [0, COMMAND.length], clamp));
  const cmdDim = interpolate(frame, [86, 96], [1, 0.7], clamp);
  const outputIn = interpolate(frame, [186, 198], [0, 1], {...clamp, easing: ease});
  const outputRule = interpolate(frame, [190, 204], [0, 1], {...clamp, easing: ease});
  const chipOut = interpolate(frame, [228, 238], [1, 0], clamp);
  const flash = interpolate(frame, [232, 236, 240], [0, 0.6, 0], clamp);

  return (
    <AbsoluteFill style={{backgroundColor: theme.baseDeep}}>
      <CameraProvider camera={camera}>
        <Layer ratio={FAR}>
          {/* the terminal should float in nothing */}
          <AbsoluteFill
            style={{
              background: `radial-gradient(ellipse at 50% 45%, ${theme.structure1} 0%, ${theme.base} 45%, ${theme.baseDeep} 100%)`,
            }}
          />
        </Layer>

        <Layer ratio={BG} blur={5}>
          <Plate src="plates/core.png" x={300} y={300} width={380} floatAmount={17} tiltAmount={1.3} floatSeed={2} />
          <Plate src="plates/orbs.png" x={2150} y={1000} width={620} floatAmount={18} tiltAmount={1.2} floatSeed={5} opacity={0.5} />
        </Layer>

        <Layer ratio={STAGE}>
          <div
            style={{
              position: 'absolute',
              left: 1200,
              top: 675,
              width: 1560,
              height: 1010,
              transform: 'translate(-50%, -50%)',
              borderRadius: 14,
              border: `1px solid ${theme.structure2}`,
              ...cardSurface('violet'),
              padding: 56,
              boxSizing: 'border-box',
              overflow: 'hidden',
              clipPath: `inset(0 0 ${((1 - borderDraw) * 100).toFixed(1)}% 0)`,
            }}
          >
            {/* one amber scan line crossing as it ignites */}
            {frame < 32 ? (
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  top: `${scan}%`,
                  width: '100%',
                  height: 2,
                  background: theme.signalAccent,
                  opacity: 0.5,
                }}
              />
            ) : null}

            <div style={{fontFamily: mono, fontSize: 34, lineHeight: 1.6, color: theme.ink}}>
              {/* the command */}
              <div style={{opacity: cmdDim, color: theme.signalAccent}}>
                {COMMAND.slice(0, typed)}
                {frame < 84 ? <span style={{opacity: frame % 20 < 10 ? 1 : 0.25}}>▍</span> : null}
              </div>

              {/* six rows, each appearing unchecked then ticking */}
              <div style={{marginTop: 34, display: 'flex', flexDirection: 'column', gap: 14}}>
                {ROWS.map((r, i) => {
                  const showAt = 96 + i * 15;
                  const tickAt = 108 + i * 15;
                  if (frame < showAt) return <div key={r} style={{height: 54}} />;
                  const appear = interpolate(frame, [showAt, showAt + 10], [0, 1], {...clamp, easing: ease});
                  const ticked = frame >= tickAt;
                  const tickFlash = interpolate(frame, [tickAt, tickAt + 2, tickAt + 10], [0, 1, 0], clamp);
                  return (
                    <div key={r} style={{display: 'flex', gap: 18, alignItems: 'center', opacity: appear}}>
                      <span
                        style={{
                          color: ticked ? theme.signalAccent : theme.structure3,
                          textShadow: tickFlash > 0 ? `0 0 ${(tickFlash * 18).toFixed(0)}px ${theme.signalAccent}` : undefined,
                        }}
                      >
                        {ticked ? '[✓]' : '[ ]'}
                      </span>
                      <span style={{opacity: ticked ? 0.95 : 0.6}}>{r}</span>
                    </div>
                  );
                })}
              </div>

              {/* the output path, a deliberate callback to Stage 06's final.mp4 */}
              <div style={{marginTop: 40, opacity: outputIn}}>
                <span style={{color: theme.signalAccent}}>→ out/final.mp4</span>
                <div
                  style={{
                    width: `${(420 * outputRule).toFixed(0)}px`,
                    height: 2,
                    background: theme.signalAccent,
                    opacity: 0.7,
                    marginTop: 14,
                  }}
                />
              </div>
            </div>
          </div>
        </Layer>

        <Layer ratio={FG} blur={13}>
          <Plate src="plates/orbs.png" x={2300} y={250} width={800} floatAmount={16} tiltAmount={1.3} floatSeed={9} opacity={0.55} />
          <Plate src="plates/clutter.png" x={330} y={1500} anchor="bottom" width={900} floatAmount={15} tiltAmount={1.2} floatSeed={11} />
        </Layer>

        <Vignette />
        <Grain id="beatd" />

        <Layer ratio={SCREEN}>
          <SceneTitle stage="The whole pipeline" title="One command" end={70} />
          <div style={{position: 'absolute', left: theme.safeArea.left, top: 930, opacity: chipOut}}>
            <Chip start={200} x={0} y={0} accent>
              done
            </Chip>
          </div>
        </Layer>

        <AbsoluteFill style={{background: theme.signalAccent, opacity: flash, pointerEvents: 'none'}} />

        <Sfx event="click" at={20} />
        <Sfx event="click" at={34} />
        <Sfx event="pop" at={82} />
        {ROWS.map((r, i) => (
          <Sfx key={r} event="click" at={108 + i * 15 + 3} />
        ))}
        <Sfx event="riser" at={189} />
        <Sfx event="chime" at={192} />
        <Sfx event="transition" at={244} />
      </CameraProvider>
    </AbsoluteFill>
  );
};
