import React from 'react';
import {AbsoluteFill, Sequence, useVideoConfig} from 'remotion';
import {
  ACCENTS,
  DepthStack,
  HudCam,
  NeonPanel,
  NeonPill,
  PillGlyph,
  PerspectiveCard,
  SatelliteChip,
  WordCaption,
  Word,
} from '../kit';
import {Plate} from './Plate';
import {FakeChart} from './FakeChart';

const ACCENT = ACCENTS.accent;

const WORDS: Word[] = [
  {text: 'access', start: 1.0, end: 1.35},
  {text: '24/7', start: 1.35, end: 1.8},
  {text: 'to', start: 1.8, end: 2.0},
  {text: 'over', start: 2.0, end: 2.3},
  {text: '200', start: 2.3, end: 2.7},
  {text: 'US', start: 2.7, end: 2.95},
  {text: 'stocks', start: 2.95, end: 3.5},
  {text: 'with', start: 4.2, end: 4.5},
  {text: 'daily', start: 4.5, end: 4.85},
  {text: 'volume', start: 4.85, end: 5.35},
  {text: 'peaking', start: 5.35, end: 5.85},
  {text: 'above', start: 5.85, end: 6.25},
  {text: '10', start: 6.25, end: 6.5},
  {text: 'million', start: 6.5, end: 7.1},
];

export const Demo: React.FC = () => {
  const hud = (
    <AbsoluteFill>
      {/* Beat 1 — the pill grows out of its seed bar, chips fly out. */}
      <Sequence from={20} durationInFrames={130}>
        <div style={{position: 'absolute', left: 0, right: 0, top: 250}}>
          <NeonPill
            accent={ACCENT}
            fontSize={48}
            hold={64}
            glyph={<PillGlyph accent={ACCENT} height={48 * 2.26} />}
            words={[
              {text: 'access', at: 6},
              {text: '24/7', at: 14},
              {text: 'to', at: 22},
            ]}
          />
          <div style={{position: 'absolute', left: 700, top: 40}}>
            <SatelliteChip label="ETFs" dx={0} dy={-90} startAt={30} accent={ACCENT} hold={52} />
            <SatelliteChip label="indices" dx={150} dy={-86} startAt={33} accent={ACCENT} hold={49} />
            <SatelliteChip label="+200 US stocks" dx={110} dy={70} startAt={36} accent={ACCENT} hold={46} />
          </div>
        </div>
      </Sequence>

      {/* Beat 2 — a container unfurls and fills with data. */}
      <Sequence from={165} durationInFrames={160}>
        <div style={{position: 'absolute', left: 70, top: 210}}>
          <NeonPanel
            width={940}
            height={470}
            accent={ACCENT}
            rotateY={-9}
            rotateX={3}
            hold={112}
            contentAt={16}
            label={[
              {text: 'Daily', at: 6},
              {text: 'DEX', at: 12},
              {text: 'volume', at: 18},
            ]}
          >
            <FakeChart accent={ACCENT} startAt={18} />
          </NeonPanel>
        </div>
      </Sequence>

      {/* Beat 3 — a screen recording arrives in 3D. */}
      <Sequence from={340} durationInFrames={150}>
        <div style={{position: 'absolute', left: 90, top: 240}}>
          <PerspectiveCard width={900} height={520} accent="#FFFFFF" rotateY={-14} hold={112}>
            <AbsoluteFill
              style={{
                background: 'linear-gradient(160deg, #10151f, #05070c)',
                padding: 28,
              }}
            >
              <FakeChart accent={ACCENT} startAt={10} />
            </AbsoluteFill>
          </PerspectiveCard>
        </div>
      </Sequence>
    </AbsoluteFill>
  );

  return (
    <DepthStack
      plate={
        <HudCam
          moves={[
            {at: 0, dur: 1, scale: 1.0},
            {at: 20, dur: 16, scale: 1.06, y: -18},
            {at: 165, dur: 18, scale: 1.0, y: 0},
            {at: 340, dur: 16, scale: 1.08, y: -24},
          ]}
        >
          <Plate />
        </HudCam>
      }
      hud={hud}
      focus={[
        {at: 0, bgBlur: 0, bgDim: 0},
        {at: 20, dur: 12, bgBlur: 7, bgDim: 0.34},
        {at: 140, dur: 14, bgBlur: 0, bgDim: 0},
        {at: 165, dur: 12, bgBlur: 10, bgDim: 0.46},
        {at: 320, dur: 14, bgBlur: 0, bgDim: 0},
        {at: 340, dur: 12, bgBlur: 12, bgDim: 0.5},
      ]}
    />
  );
};

export const DemoWithCaptions: React.FC = () => {
  const {fps} = useVideoConfig();
  return (
    <AbsoluteFill>
      <Demo />
      <WordCaption words={WORDS} fps={fps} fontSize={64} />
    </AbsoluteFill>
  );
};
