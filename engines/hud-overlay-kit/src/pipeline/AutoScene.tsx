import React from 'react';
import {AbsoluteFill, Sequence, useVideoConfig} from 'remotion';
import {
  DepthStack,
  HudCam,
  NeonPanel,
  NeonPill,
  PerspectiveCard,
  SatelliteChip,
  ScreenTakeover,
  MiniChart,
  WordCaption,
} from '../kit';
import type {FocusState} from '../kit/DepthStack';
import type {CamMove} from '../kit/HudCam';
import {DEVICE_HOLD} from './plan';
import {pickChips, pickLabel} from './label';
import type {Asset, Beat, PlannedBeat} from './types';

/**
 * Renders a plan. Transcript in, edit out.
 *
 * Everything positional is derived, not authored: a beat's device gets a slot
 * on alternating sides so two consecutive graphics never stack in the same
 * corner, and each device's own component owns its timing.
 */
export const AutoScene: React.FC<{
  plan: PlannedBeat[];
  beats: Beat[];
  assets: Asset[];
  accent: string;
  /** Brand names, so the labeller can prioritise them. */
  brands?: string[];
  plate: React.ReactNode;
  /** Alpha cut-out of the subject. Omit if you have no matte. */
  subject?: React.ReactNode;
  captionSize?: number;
}> = ({
  plan,
  beats,
  assets,
  accent,
  brands = [],
  plate,
  subject,
  captionSize = 64,
}) => {
  const {fps, width} = useVideoConfig();
  const s2f = (s: number) => Math.round(s * fps);

  const focus: FocusState[] = [{at: 0, bgBlur: 0, bgDim: 0, fgBlur: 0}];
  const camera: CamMove[] = [{at: 0, dur: 1, scale: 1}];

  plan.forEach((p) => {
    const start = s2f(p.start);
    const hold = s2f(Math.min(DEVICE_HOLD[p.device] || 0, p.end - p.start));
    if (p.device !== 'clean') {
      // Measured ramps: the dim takes 36 frames in and 32 out, the global plate
      // blur 30 in and 32 out. Both are much slower than they look — an earlier
      // version used 12/14 and read as a snap.
      focus.push({at: start, dur: 34, ...p.focus});
      focus.push({at: start + hold, dur: 32, bgBlur: 0, bgDim: 0, fgBlur: 0});
      camera.push({at: start, dur: 16, scale: p.camera?.scale ?? 1, y: p.camera?.y ?? 0});
      camera.push({at: start + hold, dur: 18, scale: 1, y: 0});
    }
  });

  // A takeover owns the whole frame, so it sits above the DepthStack, not inside it.
  const takeovers = plan.filter((p) => p.device === 'screenTakeover');

  let slot = 0;
  const hud = (
    <AbsoluteFill>
      {plan.map((p) => {
        if (p.device === 'clean' || p.device === 'punchIn') return null;
        const beat = beats[p.beat];
        const from = s2f(p.start);
        const dur = s2f(Math.min(DEVICE_HOLD[p.device], p.end - p.start)) + 20;
        const left = slot++ % 2 === 0 ? width * 0.07 : width * 0.16;
        const asset = assets.find((a) => a.id === p.assetId);

        return (
          <Sequence key={p.beat} from={from} durationInFrames={dur}>
            <div style={{position: 'absolute', left, top: width * 0.2}}>
              {renderDevice(p, beat, accent, asset, width, brands)}
            </div>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );

  const words = beats.flatMap((b) => b.words);
  const chunks = beats.flatMap((b) => splitForCaption(b.words));

  return (
    <AbsoluteFill>
      <DepthStack
        plate={<HudCam moves={camera}>{plate}</HudCam>}
        hud={hud}
        subject={subject}
        focus={focus}
      />
      {takeovers.map((p) => {
        const asset = assets.find((a) => a.id === p.assetId);
        if (!asset?.src) return null;
        const from = s2f(p.start);
        const dur = s2f(Math.min(DEVICE_HOLD.screenTakeover, p.end - p.start));
        return (
          <Sequence key={`t${p.beat}`} from={from} durationInFrames={dur}>
            <ScreenTakeover src={asset.src} duration={dur} />
          </Sequence>
        );
      })}
      <WordCaption words={words} chunks={chunks} fps={fps} fontSize={captionSize} />
    </AbsoluteFill>
  );
};

const KEYWORD = /[A-Z0-9$][\w$%.,/+-]*/g;

/** Beats can run long; captions still cap at ~7 words so they stay two lines. */
const splitForCaption = (words: {text: string; start: number; end: number}[]) => {
  const out: (typeof words)[] = [];
  for (let i = 0; i < words.length; i += 7) out.push(words.slice(i, i + 7));
  return out;
};

const renderDevice = (
  p: PlannedBeat,
  beat: Beat,
  accent: string,
  asset: Asset | undefined,
  width: number,
  brands: string[],
) => {
  const hold = Math.round(DEVICE_HOLD[p.device] * 30);

  if (p.device === 'neonPill') {
    // Pull the load-bearing words out of the line — the pill is a headline,
    // not a subtitle. Never more than four.
    const picks = p.labels ?? pickLabel(beat, 'neonPill', brands);
    const words = (picks.length ? picks : beat.text.split(' ').slice(0, 3)).map(
      (t, i) => ({text: t.replace(/[.,]$/, ''), at: 6 + i * 8}),
    );
    return <NeonPill words={words} accent={accent} fontSize={width * 0.045} hold={hold} />;
  }

  if (p.device === 'satelliteChips') {
    // Chips are labels, not clauses. Anything longer than three words is a
    // sentence fragment and reads as a mistake — drop it rather than shrink it.
    const items = (p.labels ?? pickChips(beat)).slice(0, 4);
    if (!items.length) return null;
    return (
      <div style={{position: 'relative', width: width * 0.86, height: width * 0.5}}>
        {items.map((label, i) => (
          <SatelliteChip
            key={i}
            label={label}
            dx={width * (0.2 + (i % 2) * 0.4)}
            dy={width * (0.1 + Math.floor(i / 2) * 0.22)}
            startAt={6 + i * 3}
            fontSize={width * 0.04}
            accent={accent}
            hold={hold}
          />
        ))}
      </div>
    );
  }

  if (p.device === 'neonPanel') {
    const label = (p.labels ?? pickLabel(beat, 'neonPanel', brands)).map((t, i) => ({
      text: t.replace(/[.,]$/, ''),
      at: 6 + i * 6,
    }));
    return (
      <NeonPanel
        width={width * 0.82}
        height={width * 0.42}
        accent={accent}
        label={label}
        labelSize={width * 0.028}
        rotateY={-9}
        rotateX={3}
        hold={hold}
      >
        {asset?.src ? (
          <img src={asset.src} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
        ) : asset?.kind === 'chartData' ? (
          <MiniChart accent={accent} startAt={18} />
        ) : null}
      </NeonPanel>
    );
  }

  if (p.device === 'perspectiveCard') {
    return (
      <PerspectiveCard
        width={width * 0.8}
        height={width * 0.46}
        accent="#FFFFFF"
        rotateY={-13}
        hold={hold}
      >
        {asset?.src ? (
          <img src={asset.src} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
        ) : (
          <AbsoluteFill style={{background: 'linear-gradient(160deg,#10151f,#05070c)'}} />
        )}
      </PerspectiveCard>
    );
  }

  return null;
};
