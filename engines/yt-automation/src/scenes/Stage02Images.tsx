import React from 'react';
import {AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame} from 'remotion';
import {CameraProvider, useCrane, useDrift, useTravel} from '../engine/Camera';
import {BG, FAR, FG, Layer, SCREEN, STAGE} from '../engine/Layer';
import {theme} from '../engine/theme';
import {display as fontFamily} from '../engine/fonts';
import {Plate} from '../components/Plate';
import {TextIn} from '../components/TextIn';
import {Chip, Grain, Vignette, mono} from '../components/sceneKit';
import {Sfx} from '../components/Sfx';

/**
 * STAGE 02 — IMAGES, "Down the chute" (16s / 480f).
 *
 * Spatial signature: a gravity-fed supply chute. The forge sits high-left, the
 * assets folder sits low-right, downhill. One continuous diagonal slide follows
 * the finished cutout as it falls into storage. Diagonal = useTravel (x) and
 * useCrane (y) driven with identical hop/hold timing.
 *
 * Coordinates and strings are fixed by the scene plan; nothing here is improvised.
 */

const DUR = 480;
const HOP = 48;
const HOLD_A = 300;

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.22, 1, 0.36, 1);

// Generation frame, world coords per plan
const FRAME = {x: 850, y: 465, w: 780, h: 560};
// Folder interior landing zone, world coords per plan
const LAND = {x: 1720, y: 950};

/** The forge: a code container where a generated image resolves, then gets keyed. */
const GenerationFrame: React.FC = () => {
  const frame = useCurrentFrame();

  const borderGlow = interpolate(frame, [60, 78], [0, 1], clamp);
  const greenIn = interpolate(frame, [70, 80], [0, 1], clamp);
  // The green is wiped left to right, revealing the alpha checkerboard beneath it.
  const wipe = interpolate(frame, [150, 205], [0, 100], {...clamp, easing: ease});
  // After the move the forge is gone entirely. Even at 14% the empty checkerboard slab
  // still reads as a big rectangle in the upper-left and competes with the folder, which
  // is the new subject: an emptied forge carries no information, so it leaves.
  const dim = interpolate(frame, [300, 352], [1, 0], clamp);

  return (
    <div
      style={{
        position: 'absolute',
        left: FRAME.x,
        top: FRAME.y,
        width: FRAME.w,
        height: FRAME.h,
        transform: 'translate(-50%, -50%)',
        opacity: dim,
        borderRadius: 12,
        border: `2px solid ${borderGlow > 0 ? theme.signalAccent : theme.structure2}`,
        boxShadow: borderGlow > 0 ? `0 0 ${(borderGlow * 26).toFixed(1)}px rgba(255,162,60,0.45)` : undefined,
        overflow: 'hidden',
        background: theme.baseDeep,
      }}
    >
      {/* Alpha checkerboard, revealed by the wipe. Gated until the wipe begins: showing
          transparency BEFORE anything has been generated reads as broken placeholder art. */}
      <AbsoluteFill
        style={{
          opacity: interpolate(frame, [144, 152], [0, 1], clamp),
          backgroundImage:
            'linear-gradient(45deg, rgba(255,255,255,0.10) 25%, transparent 25%, transparent 75%, rgba(255,255,255,0.10) 75%), linear-gradient(45deg, rgba(255,255,255,0.10) 25%, transparent 25%, transparent 75%, rgba(255,255,255,0.10) 75%)',
          backgroundSize: '48px 48px',
          backgroundPosition: '0 0, 24px 24px',
        }}
      />
      {/* the chroma-green generation surface */}
      <AbsoluteFill
        style={{
          background: '#00B140',
          opacity: greenIn,
          clipPath: `inset(0 0 0 ${wipe}%)`,
        }}
      />
    </div>
  );
};

/** A cutout in flight: launches upper-left, arcs down-right, lands in the folder. */
const Flyer: React.FC<{src: string; launch: number; land: number; width: number; seed: number; index: number}> = ({
  src,
  launch,
  land,
  width,
  seed,
  index,
}) => {
  const frame = useCurrentFrame();
  if (frame < launch) return null;

  const t = interpolate(frame, [launch, land], [0, 1], {...clamp, easing: Easing.bezier(0.4, 0, 0.5, 1)});
  const from = {x: 300, y: 100};
  // Fan the landings across the tray instead of stacking them on one spot: at 26px
  // apart the cutouts overlapped into an unreadable jumble.
  const x = interpolate(t, [0, 1], [from.x, LAND.x + (index - 2) * 104]);
  // arc: lift the midpoint so it reads as a thrown object, not a linear slide
  const yLinear = interpolate(t, [0, 1], [from.y, LAND.y - 20 + (index % 2) * 26]);
  const arc = Math.sin(t * Math.PI) * -140;
  const scale = interpolate(t, [0, 1], [1, 0.52], clamp);
  const settle = frame > land ? 1 + Math.sin((frame - land) * 0.5) * 0.012 * Math.max(0, 1 - (frame - land) / 20) : 1;

  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: yLinear + arc,
        width: width * scale * settle,
        transform: `translate(-50%, -50%) rotate(${(interpolate(t, [0, 1], [0, 14 + seed * 3]) * 1).toFixed(2)}deg)`,
      }}
    >
      <Img src={staticFile(src)} style={{width: '100%', display: 'block'}} />
    </div>
  );
};

export const Stage02Images: React.FC = () => {
  const frame = useCurrentFrame();
  const camX = useTravel([-350, 350], {hopDurationInFrames: HOP, holdDurationInFrames: HOLD_A});
  const camY = useCrane([-210, 210], {hopDurationInFrames: HOP, holdDurationInFrames: HOLD_A});
  const drift = useDrift({amount: 14});
  const camera = {x: camX + drift.x, y: camY + drift.y, zoom: 1};

  // The hero cutout resolves inside the forge, then detaches and rides down to the folder.
  const resolve = interpolate(frame, [78, 148], [0, 1], {...clamp, easing: ease});
  const detach = interpolate(frame, [300, 356], [0, 1], {...clamp, easing: Easing.bezier(0.4, 0, 0.5, 1)});
  const micX = interpolate(detach, [0, 1], [FRAME.x, LAND.x - 2 * 104]);
  const micY = interpolate(detach, [0, 1], [FRAME.y, LAND.y - 20]);
  // The mic plate is portrait (375x831), so it must be sized by HEIGHT to sit inside
  // the 780x560 forge: 215 wide lands it at ~477 tall, clear of the frame edges.
  const micW = interpolate(detach, [0, 1], [215, 150]);
  const micBlur = interpolate(resolve, [0, 1], [20, 0], clamp);

  return (
    <AbsoluteFill style={{backgroundColor: theme.base}}>
      <CameraProvider camera={camera}>
        <Layer ratio={FAR} blur={6}>
          <Plate src="plates/dunes.png" x={1200} y={675} width={3000} floatAmount={5} tiltAmount={0} floatSeed={1} />
        </Layer>

        <Layer ratio={BG} blur={2.5}>
          <Plate src="plates/core.png" x={1010} y={530} width={420} floatAmount={17} tiltAmount={1.3} floatSeed={2} />
          <Plate src="plates/orbs.png" x={1620} y={950} width={700} floatAmount={19} tiltAmount={1.2} floatSeed={5} opacity={0.6} />
        </Layer>

        <Layer ratio={STAGE}>
          <GenerationFrame />

          {/* the folder hosts landed files, so it barely floats and never tilts */}
          <Plate
            src="plates/folder.png"
            x={1720}
            y={990}
            width={620}
            floatAmount={2}
            tiltAmount={0}
            floatSeed={7}
          />

          {/* Hero cutout: resolves in the forge (blur 20 to 0), then rides down to the folder.
              Painted AFTER the folder so it lands INSIDE the tray; before it, the folder
              covered the mic and it read as falling behind the tray. */}
          <div
            style={{
              position: 'absolute',
              left: micX,
              top: micY,
              width: micW,
              transform: 'translate(-50%, -50%)',
              opacity: resolve,
              filter: micBlur > 0.2 ? `blur(${micBlur.toFixed(2)}px)` : undefined,
            }}
          >
            <Img src={staticFile('plates/mic.png')} style={{width: '100%', display: 'block'}} />
          </div>

          <Flyer src="plates/reel.png" launch={215} land={372} width={330} seed={1} index={0} />
          <Flyer src="plates/lens.png" launch={235} land={394} width={300} seed={2} index={1} />
          <Flyer src="plates/script.png" launch={255} land={416} width={280} seed={3} index={3} />
          <Flyer src="plates/orbs.png" launch={275} land={438} width={320} seed={4} index={4} />
        </Layer>

        <Layer ratio={FG} blur={9}>
          <Plate src="plates/fg.png" x={200} y={850} width={900} anchor="bottom" floatAmount={15} tiltAmount={1.2} floatSeed={9} />
          <Plate src="plates/fg.png" x={2500} y={1450} width={1000} anchor="bottom" flip floatAmount={16} tiltAmount={1.3} floatSeed={11} />
        </Layer>

        <Vignette />
        <Grain id="s02" />

        <Layer ratio={SCREEN}>
          <TextIn startFrame={8} endFrame={70} style={{position: 'absolute', left: theme.safeArea.left, top: theme.safeArea.top}}>
            <div style={{...theme.type.overline, fontFamily, color: theme.signalAccent, textTransform: 'uppercase'}}>
              Stage 02 · Images
            </div>
          </TextIn>

          {/* CALL */}
          <Chip start={30} end={110} x={theme.safeArea.left} y={200} accent>
            image.generate("studio mic, chroma green")
          </Chip>

          <Chip start={80} end={148} x={theme.safeArea.left} y={266}>
            RESOLVING
          </Chip>
          <Chip start={155} end={215} x={theme.safeArea.left} y={266} accent>
            KEYED · ALPHA
          </Chip>

          {/* four rapid mini-calls */}
          {[
            'gen("film reel")',
            'gen("magnifier")',
            'gen("script page")',
            'gen("orb cluster")',
          ].map((s, i) => (
            <Chip key={s} start={212 + i * 14} end={290} x={theme.safeArea.left} y={340 + i * 46} small>
              {s}
            </Chip>
          ))}

          {/* files landing */}
          {[0, 1, 2, 3, 4].map((i) => (
            <Chip key={i} start={352 + i * 22} end={462} x={1420} y={200 + i * 46} small>
              {`img_0${i + 1}.png`}
            </Chip>
          ))}

          <TextIn startFrame={430} endFrame={462} style={{position: 'absolute', left: 1420, top: 448}}>
            <div style={{...theme.type.h2, fontFamily, color: theme.ink, fontVariantNumeric: 'tabular-nums'}}>5 / 5</div>
          </TextIn>

          <Chip start={440} x={theme.safeArea.left} y={880} accent>
            assets/ · 5 png
          </Chip>
        </Layer>

        {/* SOUND. Low by design: the voiceover must always win over these. */}
        <Sfx event="click" at={36} />
        <Sfx event="riser" at={113} />
        <Sfx event="whoosh" at={207} />
        <Sfx event="chime" at={157} />
        <Sfx event="transition" at={345} />
        <Sfx event="number_land" at={361} />
        <Sfx event="number_land" at={377} />
        <Sfx event="number_land" at={399} />
        <Sfx event="number_land" at={421} />
        <Sfx event="number_land" at={443} />
        <Sfx event="chime" at={448} />
      </CameraProvider>
    </AbsoluteFill>
  );
};
