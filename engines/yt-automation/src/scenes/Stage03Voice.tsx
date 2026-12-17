import React from 'react';
import {AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame} from 'remotion';
import {CameraProvider, useDrift, usePull} from '../engine/Camera';
import {BG, FAR, FG, Layer, SCREEN, STAGE} from '../engine/Layer';
import {theme} from '../engine/theme';
import {display as fontFamily} from '../engine/fonts';
import {Plate} from '../components/Plate';
import {Chip, Grain, SceneTitle, Vignette, cardSurface, mono} from '../components/sceneKit';
import {Sfx} from '../components/Sfx';

/**
 * STAGE 03 — VOICE + SOUND, "Pull to the mix" (14s / 420f).
 *
 * Spatial signature: the only scene where the camera RETREATS. Opens tight on the
 * mic with heavy foreground bokeh (intimate, single voice), then a glacial 9% pull
 * widens the booth: the speaker crops in from the right and the single voice lane
 * condenses to make room for music and SFX lanes. The pull IS the argument.
 *
 * SCREEN is exempt from zoom, so the lane reveal is choreographed rather than
 * optical: the lanes animate on a curve synced to the pull so it reads as caused
 * by the camera. The mic shrinks for real; the lanes fake it in lockstep.
 */

const DUR = 420;
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.22, 1, 0.36, 1);

// Three sentences of VO, each a waveform burst with a deliberate flat gap after it.
const BURSTS = [
  {start: 88, end: 150, text: '"Every asset you just saw was generated."'},
  {start: 162, end: 212, text: '"One prompt in, one file back."'},
  {start: 224, end: 268, text: '"Now give it a voice."'},
];

// Lane geometry. The breath brackets MUST be derived from this, not eyeballed:
// hand-placed offsets sat ~70px left of the actual gaps.
const LANE_LEFT = theme.safeArea.left;
const LANE_WIDTH = 1680;
const TOTAL_BARS = 96;
const BAR_GAP = 4;
const BAR_W = (LANE_WIDTH - BAR_GAP * (TOTAL_BARS - 1)) / TOTAL_BARS;

/** Where a VO frame lands on the bar strip, and where that bar sits in px. */
const frameToBar = (f: number) =>
  ((f - BURSTS[0].start) / (BURSTS[BURSTS.length - 1].end - BURSTS[0].start)) * (TOTAL_BARS - 1);
const barLeft = (i: number) => LANE_LEFT + i * (BAR_W + BAR_GAP);

/** The flat gap between two consecutive sentences, in screen px. */
const gapSpan = (i: number) => {
  const left = barLeft(frameToBar(BURSTS[i].end));
  const right = barLeft(frameToBar(BURSTS[i + 1].start)) + BAR_W;
  return {left, width: right - left};
};

/** One lane of the mix: a label plus a block waveform that draws in. */
const Lane: React.FC<{
  y: number;
  label: string;
  labelStart: number;
  bars: number;
  drawStart: number;
  drawEnd: number;
  accent?: boolean;
  height: number;
  opacity?: number;
}> = ({y, label, labelStart, bars, drawStart, drawEnd, accent, height, opacity = 1}) => {
  const frame = useCurrentFrame();
  const drawn = interpolate(frame, [drawStart, drawEnd], [0, 1], {...clamp, easing: Easing.linear});

  return (
    <div style={{position: 'absolute', left: theme.safeArea.left, top: y, width: 1680, opacity}}>
      <div
        style={{
          fontFamily: mono,
          fontSize: 20,
          color: accent ? theme.signalAccent : theme.ink,
          opacity: interpolate(frame, [labelStart, labelStart + 12], [0, 0.85], clamp),
          marginBottom: 10,
          letterSpacing: '0.06em',
        }}
      >
        {label}
      </div>
      <div style={{display: 'flex', alignItems: 'center', gap: 4, height}}>
        {Array.from({length: bars}).map((_, i) => {
          const reveal = i / bars <= drawn ? 1 : 0;
          // deterministic pseudo-random envelope: no Math.random, stable across renders
          const amp = 0.28 + 0.72 * Math.abs(Math.sin(i * 1.7 + y * 0.01) * Math.cos(i * 0.43));
          return (
            <div
              key={i}
              style={{
                flex: 1,
                height: `${(amp * 100).toFixed(1)}%`,
                borderRadius: 2,
                background: accent ? theme.signalAccent : theme.structure3,
                opacity: reveal * 0.9,
              }}
            />
          );
        })}
      </div>
    </div>
  );
};

/** The voice lane: bursts of waveform with visibly flat gaps between sentences. */
const VoiceLane: React.FC<{y: number; height: number}> = ({y, height}) => {
  const frame = useCurrentFrame();

  return (
    <div style={{position: 'absolute', left: LANE_LEFT, top: y, width: LANE_WIDTH}}>
      <div style={{display: 'flex', alignItems: 'center', gap: BAR_GAP, height}}>
        {Array.from({length: TOTAL_BARS}).map((_, i) => {
          // map bar index onto the burst timeline so bars appear as each sentence is spoken
          const barFrame = interpolate(i, [0, TOTAL_BARS - 1], [BURSTS[0].start, BURSTS[2].end], clamp);
          const inBurst = BURSTS.some((b) => barFrame >= b.start && barFrame <= b.end);
          const revealed = frame >= barFrame ? 1 : 0;
          const amp = inBurst
            ? 0.22 + 0.78 * Math.abs(Math.sin(i * 1.9) * Math.cos(i * 0.51 + 0.4))
            : 0.05; // the gap: near-flat, this is the breath
          return (
            <div
              key={i}
              style={{
                flex: 1,
                height: `${(amp * 100).toFixed(1)}%`,
                minHeight: 3,
                borderRadius: 2,
                background: inBurst ? theme.ink : theme.structure2,
                opacity: revealed * (inBurst ? 0.95 : 0.6),
              }}
            />
          );
        })}
      </div>
    </div>
  );
};

/** Amber bracket clamping a flat region, labelled as a breath. */
const BreathBracket: React.FC<{left: number; width: number; y: number; label: string; start: number; end: number}> = ({
  left,
  width,
  y,
  label,
  start,
  end,
}) => {
  const frame = useCurrentFrame();
  if (frame < start || frame > end) return null;
  const t = interpolate(frame, [start, start + 12], [0, 1], {...clamp, easing: ease});
  const out = interpolate(frame, [end - 8, end], [1, 0], clamp);
  const o = Math.min(t, out);

  return (
    <div style={{position: 'absolute', left, top: y, width, opacity: o}}>
      <div style={{height: 14, borderLeft: `2px solid ${theme.signalAccent}`, borderRight: `2px solid ${theme.signalAccent}`, borderTop: `2px solid ${theme.signalAccent}`}} />
      <div
        style={{
          fontFamily: mono,
          fontSize: 19,
          color: theme.signalAccent,
          textAlign: 'center',
          marginTop: 6,
          whiteSpace: 'nowrap',
        }}
      >
        {label}
      </div>
    </div>
  );
};

export const Stage03Voice: React.FC = () => {
  const frame = useCurrentFrame();
  // 9% pull: flat at 1.09 until f60, glacial ease to 1.00 by f360.
  const zoom = interpolate(frame, [60, 360], [1.09, 1.0], {...clamp, easing: Easing.inOut(Easing.sin)});
  const drift = useDrift({amount: 12});
  const camera = {x: drift.x, y: drift.y, zoom};

  // The lane reveal is synced to the pull curve so it feels caused by the camera.
  const reveal = interpolate(frame, [300, 380], [0, 1], {...clamp, easing: ease});

  // Depth ramps: the world sharpens as context arrives, selling the reveal.
  const farBlur = interpolate(frame, [200, 360], [8, 6], clamp);
  const bgBlur = interpolate(frame, [200, 360], [5, 2], clamp);

  // the script plate hands off from the agent into the mic
  const handoff = interpolate(frame, [36, 96], [0, 1], {...clamp, easing: ease});
  const scriptX = interpolate(handoff, [0, 1], [1700, 900]);
  const scriptY = interpolate(handoff, [0, 1], [520, 660]);
  const scriptW = interpolate(handoff, [0, 1], [300, 90]);
  const scriptOpacity = interpolate(handoff, [0.75, 1], [1, 0], clamp);

  const voiceLaneY = interpolate(reveal, [0, 1], [790, 690]);
  const voiceLaneH = interpolate(reveal, [0, 1], [150, 92]);

  return (
    <AbsoluteFill style={{backgroundColor: theme.base}}>
      <CameraProvider camera={camera}>
        <Layer ratio={FAR} blur={farBlur}>
          <Plate src="plates/field.png" x={1200} y={675} width={2900} floatAmount={5} tiltAmount={0} floatSeed={1} />
          {/* dusk grade so this reads as a booth at night, not the Stage 01 daylight world */}
          <AbsoluteFill style={{background: 'rgba(21,14,46,0.40)'}} />
        </Layer>

        <Layer ratio={BG} blur={bgBlur}>
          <Plate src="plates/orbs.png" x={760} y={500} width={650} floatAmount={18} tiltAmount={1.3} floatSeed={2} opacity={0.55} />
          <Plate src="plates/core.png" x={1700} y={480} width={380} floatAmount={17} tiltAmount={1.2} floatSeed={4} />
        </Layer>

        <Layer ratio={STAGE}>
          <Plate src="plates/mic.png" x={860} y={640} width={480} floatAmount={16} tiltAmount={1.2} floatSeed={6} />
          {/* half-cropped at 1.09, fully revealed by the pull: the move's physical payoff */}
          <Plate src="plates/speaker.png" x={1620} y={700} width={460} floatAmount={13} tiltAmount={1.0} floatSeed={8} />

          <div
            style={{
              position: 'absolute',
              left: scriptX,
              top: scriptY,
              width: scriptW,
              transform: 'translate(-50%, -50%)',
              opacity: scriptOpacity,
            }}
          >
            <Img src={staticFile('plates/script.png')} style={{width: '100%', display: 'block'}} />
          </div>
        </Layer>

        <Layer ratio={FG} blur={14}>
          <Plate src="plates/fg.png" x={250} y={1360} width={1300} anchor="bottom" floatAmount={15} tiltAmount={1.1} floatSeed={9} />
          <Plate src="plates/orbs.png" x={2180} y={130} width={760} floatAmount={17} tiltAmount={1.3} floatSeed={11} opacity={0.7} />
        </Layer>

        <Vignette />
        <Grain id="s03" />

        <Layer ratio={SCREEN}>
          <SceneTitle stage="Stage 03" title="Voice + Sound" end={70} />

          <Chip start={30} end={100} x={theme.safeArea.left} y={theme.safeArea.top + 150} accent>
            tts.speak(script.md, voice=&quot;am_michael&quot;)
          </Chip>

          {/* sentence ghosts above their bursts */}
          {BURSTS.map((b, i) => (
            <div
              key={b.text}
              style={{
                position: 'absolute',
                left: theme.safeArea.left,
                // Inside the scrim, not above it: on the open background this text sat over
                // the mic and the dusk gradient at low contrast and failed to read.
                top: voiceLaneY - 58,
                fontFamily,
                fontSize: 30,
                fontWeight: 500,
                color: theme.ink,
                // Each sentence must be fully gone before the next arrives: overlapping
                // fades left two lines stacked on the same baseline, unreadable.
                opacity:
                  interpolate(frame, [b.start, b.start + 12], [0, 0.9], clamp) *
                  interpolate(
                    frame,
                    i < BURSTS.length - 1 ? [BURSTS[i + 1].start - 14, BURSTS[i + 1].start - 2] : [280, 296],
                    [1, 0],
                    clamp,
                  ),
              }}
            >
              {b.text}
            </div>
          ))}

          {/* Mixer scrim. Without it the waveform bars draw straight through the mic stand
              and the speaker, which reads as mess rather than as an overlay panel. */}
          <div
            style={{
              position: 'absolute',
              left: theme.safeArea.left - 28,
              top: voiceLaneY - 74,
              width: 1736,
              height: interpolate(reveal, [0, 1], [268, 410], clamp),
              borderRadius: 12,
              ...cardSurface('violet'),
              border: `1px solid ${theme.structure1}`,
              opacity: interpolate(frame, [76, 96], [0, 1], clamp),
            }}
          />

          <VoiceLane y={voiceLaneY} height={voiceLaneH} />

          {/* The breaths: brackets clamp the two flat regions, positions computed from the
              lane geometry so they sit exactly under the gaps they are labelling. */}
          <BreathBracket
            left={gapSpan(0).left}
            width={gapSpan(0).width}
            y={voiceLaneY + voiceLaneH + 12}
            label="breath · 400ms"
            start={205}
            end={300}
          />
          <BreathBracket
            left={gapSpan(1).left}
            width={gapSpan(1).width}
            y={voiceLaneY + voiceLaneH + 12}
            label="breath · 350ms"
            start={225}
            end={300}
          />

          {/* right-aligned so it shares the scrim's top row with the sentence ghosts */}
          <Chip start={262} x={1420} y={voiceLaneY - 62} accent>
            voiceover.wav · 0:42
          </Chip>

          {/* the mix: two more lanes slide up beneath the voice, synced to the pull */}
          <div style={{opacity: reveal, transform: `translateY(${((1 - reveal) * 70).toFixed(1)}px)`}}>
            <Lane
              y={824}
              label="MUSIC · bed_amber.mp3"
              labelStart={310}
              bars={64}
              drawStart={312}
              drawEnd={372}
              height={54}
            />
            <Lane
              y={940}
              label="SFX · whoosh, click, rise"
              labelStart={330}
              bars={48}
              drawStart={332}
              drawEnd={392}
              height={54}
              accent
            />
          </div>
        </Layer>

        {/* SOUND. Low by design: the voiceover must always win over these. */}
        <Sfx event="click" at={36} />
        <Sfx event="paper" at={50} />
        <Sfx event="pop" at={91} />
        <Sfx event="pop" at={165} />
        <Sfx event="pop" at={227} />
        <Sfx event="chime" at={262} />
        <Sfx event="whoosh" at={341} />
        <Sfx event="click" at={312} />
        <Sfx event="click" at={332} />
      </CameraProvider>
    </AbsoluteFill>
  );
};
