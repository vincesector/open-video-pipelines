// Word-by-word caption line. Ported from dynamic-edit's RunningCaption.tsx:
// same reveal stagger, same per-word styling approach. Adapted for raw-edit's
// simpler data (no pre-marked emphasis words -- edit.json's caption schema is
// just {word, start, end}) by highlighting whichever word is currently being
// spoken, the same active-word technique video-editor's CaptionsTrack.tsx
// uses. One real render path, not two competing caption engines.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {fontPairings, type FontPairingId} from './fontPairings';
import {brand} from './brand';

export type CaptionToken = {text: string; active: boolean};

type Props = {
  tokens: CaptionToken[];
  pairing?: FontPairingId;
  fontSize?: number;
  accent?: string;
};

const revealProgress = (frame: number, start: number, duration: number) => {
  if (frame < start) return 0;
  if (frame > start + duration) return 1;
  return (frame - start) / duration;
};

export const RunningCaption: React.FC<Props> = ({
  tokens,
  pairing = 'helvetica-instrument',
  fontSize = 58,
  accent = brand.colors.accent,
}) => {
  const frame = useCurrentFrame();
  const fonts = fontPairings[pairing];

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignItems: 'baseline',
        gap: `0 ${fontSize * 0.26}px`,
        width: '100%',
      }}
    >
      {tokens.map((token, i) => {
        const t = revealProgress(frame, i * 1.5, 7);
        return (
          <span
            key={`${token.text}-${i}`}
            style={{
              display: 'inline-block',
              opacity: t,
              transform: `translateY(${(1 - t) * 14}px)`,
              fontFamily: fonts.baseFamily,
              fontWeight: fonts.baseWeight,
              color: token.active ? accent : '#ffffff',
              fontSize,
              letterSpacing: -0.5,
              textShadow: '0 3px 10px rgba(0,0,0,0.92), 0 0 36px rgba(0,0,0,0.7)',
              WebkitTextStroke: '1px rgba(0,0,0,0.4)',
              paintOrder: 'stroke fill',
            }}
          >
            {token.text}
          </span>
        );
      })}
    </div>
  );
};
