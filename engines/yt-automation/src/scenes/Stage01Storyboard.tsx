import React from 'react';
import {AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame} from 'remotion';
import {CameraProvider, useDrift, usePush} from '../engine/Camera';
import {BG, FAR, FG, Layer, SCREEN, STAGE} from '../engine/Layer';
import {theme} from '../engine/theme';
import {display as fontFamily} from '../engine/fonts';
import {Plate} from '../components/Plate';
import {TextIn} from '../components/TextIn';
import {Chip, Grain, SceneTitle, Vignette, cardSurface, mono} from '../components/sceneKit';
import {Sfx} from '../components/Sfx';

/**
 * STAGE 01 — STORYBOARD (12s / 360f).
 *
 * One idea: the script becomes a shot-by-shot plan.
 *
 * Single slow push. The shot table is CODE-drawn and pinned to SCREEN, because
 * tables are what code renders beautifully and pinning keeps the type crisp while
 * the world pushes behind it.
 */

const DUR = 360;
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.22, 1, 0.36, 1);

const COLS = [
  {key: 'shot', label: 'Shot', width: 96},
  {key: 'cutout', label: 'Cutout', width: 132},
  {key: 'text', label: 'On-screen text', width: 0},
  {key: 'annotation', label: 'Annotation', width: 168},
];

const ROWS = [
  {shot: '01', text: 'Wire fraud is real', annotation: 'circle', at: 96},
  {shot: '02', text: '$275M lost in 2025', annotation: 'underline', at: 112},
  {shot: '03', text: 'Call. Verify. Then send.', annotation: 'strike', at: 128},
  {shot: '04', text: 'Before you sign', annotation: 'stamp', at: 144},
];

const HIGHLIGHT_ROW = 1;
const HIGHLIGHT_AT = 196;
const EXPAND_AT = 236; // the highlighted row opens to show its three parts

const cell: React.CSSProperties = {
  ...theme.type.tick,
  fontFamily,
  opacity: 1,
  color: theme.ink,
  display: 'flex',
  alignItems: 'center',
};

const ShotTable: React.FC = () => {
  const frame = useCurrentFrame();
  const framePop = interpolate(frame, [78, 92], [0, 1], {...clamp, easing: ease});
  const expand = interpolate(frame, [EXPAND_AT, EXPAND_AT + 20], [0, 1], {...clamp, easing: ease});

  return (
    <div
      style={{
        position: 'absolute',
        left: 760,
        top: 262,
        width: 1040,
        padding: '26px 30px 30px',
        borderRadius: 10,
        border: `1px solid ${theme.structure2}`,
        ...cardSurface('violet'),
        opacity: framePop,
        transform: `translateY(${((1 - framePop) * 14).toFixed(2)}px)`,
      }}
    >
      <div style={{display: 'flex', gap: 20, paddingBottom: 14}}>
        {COLS.map((c) => (
          <div
            key={c.key}
            style={{
              ...theme.type.overline,
              fontFamily,
              color: theme.signalAccent,
              textTransform: 'uppercase',
              width: c.width || undefined,
              flex: c.width ? undefined : 1,
            }}
          >
            {c.label}
          </div>
        ))}
      </div>
      <div style={{height: 1, background: theme.structure2, opacity: 0.8}} />

      {ROWS.map((r, i) => {
        const isHot = i === HIGHLIGHT_ROW;
        const hot = isHot ? interpolate(frame, [HIGHLIGHT_AT, HIGHLIGHT_AT + 14], [0, 1], {...clamp, easing: ease}) : 0;
        return (
          <div key={r.shot}>
            <TextIn startFrame={r.at}>
              <div
                style={{
                  display: 'flex',
                  gap: 20,
                  alignItems: 'center',
                  padding: '16px 12px',
                  margin: '0 -12px',
                  borderRadius: 6,
                  borderBottom: `1px solid ${theme.structure1}`,
                  background: `rgba(255,162,60,${(hot * 0.12).toFixed(3)})`,
                  boxShadow: hot > 0 ? `inset 0 0 0 ${(hot * 1.5).toFixed(2)}px ${theme.signalAccent}` : undefined,
                }}
              >
                <div style={{...cell, width: 96}}>
                  <span
                    style={{
                      ...theme.type.tick,
                      fontFamily,
                      fontVariantNumeric: 'tabular-nums',
                      color: theme.baseDeep,
                      background: hot > 0.5 ? theme.signalAccent : theme.structure3,
                      padding: '4px 12px',
                      borderRadius: 4,
                      fontWeight: 600,
                    }}
                  >
                    {r.shot}
                  </span>
                </div>
                <div style={{...cell, width: 132}}>
                  <div
                    style={{
                      width: 104,
                      height: 40,
                      borderRadius: 5,
                      background: `linear-gradient(120deg, ${theme.structure2}, ${theme.counterAccent})`,
                      opacity: 0.85,
                    }}
                  />
                </div>
                <div style={{...cell, flex: 1}}>{r.text}</div>
                <div style={{...cell, width: 168}}>
                  <span
                    style={{
                      ...theme.type.tick,
                      fontFamily,
                      color: theme.ink,
                      border: `1px solid ${theme.structure3}`,
                      ...cardSurface('violet', true),
                      padding: '6px 13px',
                      borderRadius: 4,
                    }}
                  >
                    {r.annotation}
                  </span>
                </div>
              </div>
            </TextIn>

            {/* the highlighted row opens to show what one beat actually contains */}
            {isHot ? (
              <div
                style={{
                  height: expand * 132,
                  overflow: 'hidden',
                  opacity: expand,
                  display: 'flex',
                  gap: 14,
                  paddingTop: expand * 14,
                }}
              >
                {[
                  {label: 'cutout', body: 'house.png · keyed'},
                  {label: 'on-screen text', body: '"$275M lost in 2025"'},
                  {label: 'annotation', body: 'underline · 0.4s'},
                ].map((part, k) => (
                  <div
                    key={part.label}
                    style={{
                      flex: 1,
                      borderRadius: 6,
                      border: `1px solid ${theme.structure2}`,
                      ...cardSurface('violet', true),
                      padding: '12px 14px',
                      transform: `translateY(${((1 - expand) * (12 + k * 6)).toFixed(1)}px)`,
                    }}
                  >
                    <div style={{fontFamily: mono, fontSize: 17, color: theme.signalAccent, letterSpacing: '0.05em'}}>
                      {part.label}
                    </div>
                    <div style={{fontFamily, fontSize: 21, color: theme.ink, marginTop: 7}}>{part.body}</div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
};

export const Stage01Storyboard: React.FC = () => {
  const frame = useCurrentFrame();
  const zoom = usePush({amount: 0.05, durationInFrames: DUR});
  const drift = useDrift({amount: 12});
  const camera = {x: drift.x, y: drift.y, zoom};

  // the agent reads the script and fires the call that builds the table
  const call = interpolate(frame, [46, 82], [0, 1], {...clamp, easing: ease});
  const callX = interpolate(call, [0, 1], [1520, 900]);
  const callY = interpolate(call, [0, 1], [430, 560]);
  const callOpacity = interpolate(call, [0, 0.12, 0.85, 1], [0, 1, 1, 0], clamp);

  return (
    <AbsoluteFill style={{backgroundColor: theme.base}}>
      <CameraProvider camera={camera}>
        <Layer ratio={FAR} blur={6}>
          <Plate src="plates/field.png" x={1300} y={675} width={4200} floatAmount={5} tiltAmount={0} floatSeed={1} />
        </Layer>

        <Layer ratio={BG} blur={2.5}>
          <Plate src="plates/orbs.png" x={820} y={260} width={420} floatAmount={18} tiltAmount={1.3} floatSeed={2} opacity={0.6} />
          <Plate src="plates/core.png" x={1560} y={430} width={400} floatAmount={17} tiltAmount={1.2} floatSeed={7} />
        </Layer>

        <Layer ratio={STAGE}>
          <Plate src="plates/script.png" x={660} y={690} width={430} floatAmount={17} tiltAmount={1.5} floatSeed={4} />
        </Layer>

        <Layer ratio={FG} blur={9}>
          <Plate src="plates/fg.png" x={320} y={1330} width={700} anchor="bottom" floatAmount={15} tiltAmount={1.2} floatSeed={9} />
          <Plate src="plates/fg.png" x={2050} y={1360} width={560} anchor="bottom" flip floatAmount={16} tiltAmount={1.3} floatSeed={11} />
        </Layer>

        <Vignette />
        <Grain id="s01" />

        <Layer ratio={SCREEN}>
          <SceneTitle stage="Stage 01" title="Storyboard" end={92} />

          <TextIn startFrame={30} style={{position: 'absolute', left: 250, top: 880}}>
            <div style={{...theme.type.label, fontFamily, color: theme.ink, opacity: 0.85}}>your VO script</div>
          </TextIn>

          {/* the agent's tool call, travelling from the core to the script */}
          <div
            style={{
              position: 'absolute',
              left: callX,
              top: callY,
              transform: 'translate(-50%, -50%)',
              opacity: callOpacity,
              fontFamily: mono,
              fontSize: 24,
              color: theme.signalAccent,
              ...cardSurface('violet'),
              border: '1px solid rgba(255,162,60,0.5)',
              borderRadius: 5,
              padding: '10px 16px',
              whiteSpace: 'nowrap',
            }}
          >
            plan(script.md)
          </div>

          <ShotTable />

          <Chip start={286} x={760} y={880}>
            every beat gets its image, its words, its annotation
          </Chip>
        </Layer>

        {/* SOUND. Levels are deliberately low: the voiceover has to win. */}
        <Sfx event="paper" at={38} />
        <Sfx event="whoosh" at={53} />
        <Sfx event="click" at={86} />
        {ROWS.map((r) => (
          <Sfx key={r.shot} event="click" at={r.at + 4 + 4} />
        ))}
        <Sfx event="chime" at={HIGHLIGHT_AT + 4 + 1} />
        <Sfx event="pop" at={EXPAND_AT + 2 + 5} />
      </CameraProvider>
    </AbsoluteFill>
  );
};
