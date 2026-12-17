import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
import {CameraProvider, useCrane, useDrift} from '../engine/Camera';
import {BG, FAR, FG, Layer, SCREEN, STAGE} from '../engine/Layer';
import {theme} from '../engine/theme';
import {display as fontFamily} from '../engine/fonts';
import {Plate} from '../components/Plate';
import {Chip, Grain, SceneTitle, Vignette, cardSurface, mono} from '../components/sceneKit';
import {Sfx} from '../components/Sfx';

/**
 * STAGE 06 — RENDER + QA, "The tower" (13s / 390f).
 *
 * Spatial signature: the only pure vertical move, and the only scene whose
 * atmosphere changes as you travel. Encode floor at the base, QA floor above it,
 * and a summit of open dawn sky. The BG is a code gradient shaft, opaque at the
 * bottom and thinning near the top, so the sun on FAR is revealed only at the
 * summit: rising out of the machine into daylight.
 *
 * The QA floor deliberately CATCHES something (one frame flags red, gets patched,
 * turns green). A pipeline that audits itself is more honest than one that passes.
 */

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.22, 1, 0.36, 1);

const RISE = 55;
const HOLD = 130;

const TOTAL_FRAMES = 17430; // 9:41 at 30fps, matching the final card
const BAD_CELL = 9;

/** Encode panel: progress bar plus a tabular frame counter. */
const EncodePanel: React.FC = () => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [30, 126], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const done = frame >= 126;
  const count = Math.round(p * TOTAL_FRAMES);
  const flash = interpolate(frame, [126, 130, 138], [0, 1, 0], clamp);

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: 560,
        transform: 'translate(-50%, -50%)',
        borderRadius: 10,
        border: `1px solid ${theme.structure2}`,
        ...cardSurface('violet'),
        padding: '26px 28px',
        boxSizing: 'border-box',
      }}
    >
      <div style={{fontFamily: mono, fontSize: 21, color: theme.signalAccent, letterSpacing: '0.06em'}}>
        {done ? 'ENCODED' : 'ENCODING'}
      </div>
      <div
        style={{
          fontFamily: mono,
          fontSize: 30,
          color: theme.ink,
          fontVariantNumeric: 'tabular-nums',
          marginTop: 14,
        }}
      >
        {`frame ${String(count).padStart(5, '0')} / ${TOTAL_FRAMES}`}
      </div>
      <div style={{height: 12, borderRadius: 6, background: 'rgba(255,255,255,0.08)', marginTop: 18, overflow: 'hidden'}}>
        <div
          style={{
            width: `${(p * 100).toFixed(1)}%`,
            height: '100%',
            background: theme.signalAccent,
            boxShadow: flash > 0 ? `0 0 ${(flash * 30).toFixed(0)}px ${theme.signalAccent}` : undefined,
          }}
        />
      </div>
    </div>
  );
};

/** The QA contact sheet: cells cascade in, a beam sweeps, one cell fails and is patched. */
const ContactSheet: React.FC = () => {
  const frame = useCurrentFrame();
  const CELLS = 18;
  const scanY = interpolate(frame, [215, 258], [0, 100], clamp);
  const scanOn = frame >= 215 && frame <= 262;

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: 1400,
        transform: 'translate(-50%, -50%)',
        display: 'grid',
        gridTemplateColumns: 'repeat(6, 1fr)',
        gap: 14,
        padding: 22,
        borderRadius: 10,
        ...cardSurface('violet'),
        border: `1px solid ${theme.structure1}`,
        boxSizing: 'border-box',
      }}
    >
      {Array.from({length: CELLS}).map((_, i) => {
        const at = 186 + i * 3;
        const o = interpolate(frame, [at, at + 12], [0, 1], {...clamp, easing: ease});
        const row = Math.floor(i / 6);
        const rowY = (row / 2) * 100;
        const beamOnRow = scanOn && Math.abs(rowY - scanY) < 34;

        const isBad = i === BAD_CELL;
        const flaggedRed = isBad && frame >= 245 && frame < 268;
        // the patch lands and the cell goes green
        const fixedGreen = isBad && frame >= 268;
        const passed = !isBad && scanOn && rowY < scanY;
        // Only a brief dip while it re-renders. Fading the bad cell to 25% made the
        // single most important beat in the scene (QA catching something) nearly invisible.
        const patchDissolve = isBad ? interpolate(frame, [258, 263, 268], [1, 0.45, 1], clamp) : 1;

        const border = flaggedRed
          ? '#FF4A4A'
          : fixedGreen
            ? '#5BE38C'
            : passed || frame > 262
              ? 'rgba(91,227,140,0.55)'
              : theme.structure2;

        return (
          <div
            key={i}
            style={{
              opacity: o * (isBad ? patchDissolve : 1),
              aspectRatio: '16 / 9',
              borderRadius: 5,
              border: `${flaggedRed || fixedGreen ? 3 : 2}px solid ${border}`,
              background: flaggedRed
                ? 'linear-gradient(140deg, #5B1B2A, #8C2033)'
                : `linear-gradient(${120 + i * 13}deg, ${theme.structure1}, ${theme.structure2})`,
              boxShadow: flaggedRed
                ? '0 0 26px rgba(255,74,74,0.75)'
                : fixedGreen
                  ? '0 0 20px rgba(91,227,140,0.5)'
                  : beamOnRow
                    ? '0 0 16px rgba(255,162,60,0.4)'
                    : undefined,
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: 5,
                bottom: 4,
                fontFamily: mono,
                fontSize: 13,
                color: theme.ink,
                opacity: 0.6,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {String(8940 + i * 21).padStart(5, '0')}
            </div>
          </div>
        );
      })}

      {scanOn ? (
        <div
          style={{
            position: 'absolute',
            left: 8,
            right: 8,
            top: `${scanY}%`,
            height: 2,
            background: theme.signalAccent,
            boxShadow: `0 0 16px ${theme.signalAccent}`,
          }}
        />
      ) : null}
    </div>
  );
};

export const Stage06Render: React.FC = () => {
  const frame = useCurrentFrame();
  const camY = useCrane([520, 0, -520], {hopDurationInFrames: RISE, holdDurationInFrames: HOLD});
  const drift = useDrift({amount: 12});
  const camera = {x: drift.x, y: camY + drift.y, zoom: 1};

  // The shaft thins as we climb, revealing the dawn on FAR only at the summit.
  const shaftFade = interpolate(frame, [290, 344], [1, 0], {...clamp, easing: ease});

  const cardIn = interpolate(frame, [348, 368], [0, 1], {...clamp, easing: ease});
  const ring = interpolate(frame, [352, 384], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const cardLift = interpolate(frame, [375, 389], [0, -70], {...clamp, easing: Easing.in(Easing.cubic)});
  const cardScale = interpolate(frame, [375, 389], [1, 1.5], {...clamp, easing: Easing.in(Easing.cubic)});
  const flash = interpolate(frame, [382, 386, 390], [0, 0.55, 0], clamp);

  return (
    <AbsoluteFill style={{backgroundColor: theme.baseDeep}}>
      <CameraProvider camera={camera}>
        <Layer ratio={FAR} blur={3}>
          <Plate src="plates/field.png" x={1200} y={550} width={2900} floatAmount={5} tiltAmount={0} floatSeed={1} />
        </Layer>

        <Layer ratio={BG} blur={4}>
          {/* the shaft: a code gradient, so its height is free and it can exceed the canvas */}
          <div
            style={{
              position: 'absolute',
              left: -400,
              top: -200,
              width: 3200,
              height: 2400,
              background: `linear-gradient(to top, ${theme.baseDeep} 0%, ${theme.baseDeep} 38%, rgba(21,14,46,0.72) 62%, rgba(21,14,46,0) 88%)`,
              opacity: shaftFade,
            }}
          />
          <Plate src="plates/orbs.png" x={620} y={830} width={600} floatAmount={18} tiltAmount={1.2} floatSeed={3} opacity={0.5} />
          <Plate src="plates/core.png" x={1720} y={810} width={380} floatAmount={17} tiltAmount={1.3} floatSeed={5} />
          <Plate src="plates/orbs.png" x={950} y={240} width={500} floatAmount={16} tiltAmount={1.4} floatSeed={8} opacity={0.4} />
        </Layer>

        <Layer ratio={STAGE}>
          {/* encode floor */}
          <Plate src="plates/reel.png" x={1050} y={1220} width={700} floatAmount={13} tiltAmount={1.1} floatSeed={7} />
          <div style={{position: 'absolute', left: 1620, top: 1160}}>
            <EncodePanel />
          </div>

          {/* QA floor */}
          <div style={{position: 'absolute', left: 1200, top: 665}}>
            <ContactSheet />
          </div>

          {/* summit: the finished file drops into the waiting folder */}
          <Plate src="plates/folder.png" x={1520} y={300} width={480} floatAmount={2} tiltAmount={0} floatSeed={9} />
          <div
            style={{
              position: 'absolute',
              left: 1150,
              top: 150,
              transform: `translate(-50%, -50%) translateY(${cardLift.toFixed(1)}px) scale(${cardScale.toFixed(3)})`,
              opacity: cardIn,
            }}
          >
            {/* the expanding amber ring behind the card */}
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                width: 60 + ring * 520,
                height: 60 + ring * 520,
                marginLeft: -(30 + ring * 260),
                marginTop: -(30 + ring * 260),
                borderRadius: '50%',
                border: `2px solid ${theme.signalAccent}`,
                opacity: (1 - ring) * 0.55,
              }}
            />
            <div
              style={{
                fontFamily: mono,
                fontSize: 32,
                color: theme.ink,
                ...cardSurface('violet'),
                border: `2px solid ${theme.signalAccent}`,
                borderRadius: 8,
                padding: '22px 34px',
                whiteSpace: 'nowrap',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              final.mp4 · 1920x1080 · 09:41
            </div>
          </div>
        </Layer>

        <Layer ratio={FG} blur={8}>
          <Plate src="plates/orbs.png" x={350} y={1750} width={1000} floatAmount={16} tiltAmount={1.2} floatSeed={11} opacity={0.7} />
          <Plate src="plates/reel.png" x={2050} y={350} width={620} floatAmount={17} tiltAmount={1.5} floatSeed={13} opacity={0.7} />
        </Layer>

        <Vignette />
        <Grain id="s06" />

        {/* the hand-off flash back to the presenter */}
        <AbsoluteFill style={{background: theme.signalAccent, opacity: flash, pointerEvents: 'none'}} />

        <Layer ratio={SCREEN}>
          <SceneTitle stage="Stage 06" title="Render + QA" end={70} />
          <Chip start={22} end={90} x={theme.safeArea.left} y={theme.safeArea.top + 150} accent>
            render(timeline.tsx, out=&quot;final.mp4&quot;)
          </Chip>

          <Chip start={212} end={290} x={theme.safeArea.left} y={theme.safeArea.top + 150} accent>
            QA SWEEP
          </Chip>
          <Chip start={246} end={284} x={theme.safeArea.left} y={theme.safeArea.top + 214}>
            frame 09121 · caption clipped
          </Chip>
          <Chip start={254} end={275} x={theme.safeArea.left} y={theme.safeArea.top + 272} accent>
            patch(09121)
          </Chip>
          <Chip start={276} end={296} x={theme.safeArea.left} y={theme.safeArea.top + 272}>
            fixed
          </Chip>

          {/* PASS stamp */}
          <div
            style={{
              position: 'absolute',
              right: theme.safeArea.right,
              top: 250,
              fontFamily: mono,
              fontSize: 40,
              letterSpacing: '0.14em',
              color: '#5BE38C',
              border: '3px solid #5BE38C',
              borderRadius: 8,
              padding: '12px 26px',
              transform: 'rotate(-7deg)',
              opacity:
                interpolate(frame, [282, 292], [0, 1], clamp) * interpolate(frame, [300, 312], [1, 0], clamp),
            }}
          >
            PASS
          </div>
        </Layer>

        {/* SOUND. Low by design: the voiceover must always win over these. */}
        <Sfx event="click" at={28} />
        <Sfx event="riser_long" at={88} />
        <Sfx event="chime" at={132} />
        <Sfx event="whoosh" at={167} />
        <Sfx event="click" at={189} />
        <Sfx event="pop" at={246} />
        <Sfx event="chime" at={278} />
        <Sfx event="chime" at={284} />
        <Sfx event="whoosh" at={327} />
        <Sfx event="hit" at={350} />
        <Sfx event="whoosh_fast" at={408} />
      </CameraProvider>
    </AbsoluteFill>
  );
};
