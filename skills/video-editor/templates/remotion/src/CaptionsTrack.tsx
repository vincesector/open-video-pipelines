// Word captions: page-grouped, active-word highlight, placement-aware.
// See references/captions.md before changing anything here -- the page-grouping,
// active-word math, and placement logic are already solved and shipped.
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AbsoluteFill,
  Sequence,
  cancelRender,
  continueRender,
  delayRender,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {createTikTokStyleCaptions, type Caption, type TikTokPage} from '@remotion/captions';
import {loadFont} from '@remotion/google-fonts/Montserrat';

const {fontFamily: montserrat} = loadFont('normal', {weights: ['700', '800', '900'], subsets: ['latin']});
const ACCENT = '#FFD23F';

// Production value, don't tune this per-project without a reason: how long a caption
// "page" stays on screen before the next word-group takes over.
const COMBINE_MS = 1100;

export type CaptionsPlacement = {
  bottom: number; // paddingBottom on the canvas; 600 = chest height on a 1920-tall frame
  pill?: boolean; // dark pill background, for screenshare/legibility over bright content
  faceZone?: {x: number; y: number; w: number; h: number}; // warns if the placement band overlaps it
};

// Chest height on a 1920-tall vertical canvas: baseline lands ~69% down the frame,
// never bottom-crammed, never over a standard headshot's face_zone.
export const CHEST_HEIGHT_BOTTOM = 600;

const CaptionPage: React.FC<{page: TikTokPage; placement: CaptionsPlacement; canvasHeight: number}> = ({
  page,
  placement,
  canvasHeight,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const absoluteTimeMs = page.startMs + (frame / fps) * 1000;

  // pop-in that settles at exactly 1, no residual sub-pixel wobble
  const scale = interpolate(frame, [0, 5], [0.96, 1], {extrapolateRight: 'clamp'});

  if (placement.faceZone) {
    const capTop = canvasHeight - placement.bottom - 160;
    const capBottom = canvasHeight - placement.bottom;
    const overlaps = capBottom > placement.faceZone.y && capTop < placement.faceZone.y + placement.faceZone.h;
    if (overlaps) {
      // eslint-disable-next-line no-console
      console.warn('CaptionsTrack: placement overlaps faceZone, adjust `bottom` (references/captions.md)');
    }
  }

  return (
    <AbsoluteFill style={{justifyContent: 'flex-end', alignItems: 'center', paddingBottom: placement.bottom}}>
      <div
        style={{
          fontFamily: montserrat,
          fontWeight: 800,
          fontSize: 58,
          lineHeight: 1.3,
          textAlign: 'center',
          maxWidth: '84%',
          whiteSpace: 'pre-wrap',
          color: 'white',
          transform: `perspective(100px) scale(${scale})`,
          willChange: 'transform',
          textShadow: '0 0 14px rgba(0,0,0,0.85), 0 3px 6px rgba(0,0,0,0.9), 0 0 3px rgba(0,0,0,1)',
          WebkitTextStroke: '1.5px rgba(0,0,0,0.55)',
          paintOrder: 'stroke fill',
          ...(placement.pill ? {backgroundColor: 'rgba(8,8,10,0.72)', padding: '10px 26px', borderRadius: 16} : {}),
        }}
      >
        {page.tokens.map((token) => {
          const isActive = token.fromMs <= absoluteTimeMs && token.toMs > absoluteTimeMs;
          return (
            <span key={token.fromMs} style={{color: isActive ? ACCENT : 'white'}}>
              {token.text}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// placement can be a single object for the whole comp, or a function of the page's
// startFrame for scenes where facecam/screenshare layout changes mid-video.
export const CaptionsTrack: React.FC<{
  captionsFile?: string;
  placement: CaptionsPlacement | ((startFrame: number) => CaptionsPlacement);
}> = ({captionsFile = 'captions.json', placement}) => {
  const {fps, height} = useVideoConfig();
  const [captions, setCaptions] = useState<Caption[] | null>(null);
  const [handle] = useState(() => delayRender('load captions'));

  const fetchCaptions = useCallback(async () => {
    try {
      const res = await fetch(staticFile(captionsFile));
      const data = (await res.json()) as Caption[];
      setCaptions(data);
      continueRender(handle);
    } catch (e) {
      cancelRender(e);
    }
  }, [captionsFile, handle]);

  useEffect(() => {
    fetchCaptions();
  }, [fetchCaptions]);

  const pages = useMemo(() => {
    if (!captions) return [];
    return createTikTokStyleCaptions({captions, combineTokensWithinMilliseconds: COMBINE_MS}).pages;
  }, [captions]);

  if (!captions) return null;

  return (
    <AbsoluteFill>
      {pages.map((page, index) => {
        const nextPage = pages[index + 1] ?? null;
        const startFrame = Math.round((page.startMs / 1000) * fps);
        const endFrame = Math.round(
          Math.min(
            nextPage ? (nextPage.startMs / 1000) * fps : Infinity,
            startFrame + (COMBINE_MS / 1000) * fps,
          ),
        );
        const durationInFrames = endFrame - startFrame;
        if (durationInFrames <= 0) return null;
        const p = typeof placement === 'function' ? placement(startFrame) : placement;
        return (
          <Sequence key={index} from={startFrame} durationInFrames={durationInFrames}>
            <CaptionPage page={page} placement={p} canvasHeight={height} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
