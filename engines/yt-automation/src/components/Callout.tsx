import React from 'react';
import {interpolate, useCurrentFrame} from 'remotion';
import {theme} from '../engine/theme';
import {TextIn} from './TextIn';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const STANDOFF = 12;
const DRAW_DUR = 10;
const CHIP_STAGGER = 4;

/**
 * Anchor dot + leader line (exactly one 90° bend, 12px standoff, draws on in
 * 10f) + label chip (lands 4f after the line starts). Screen-space only —
 * pass pixel coordinates on the 1920x1080 canvas. Max 3 callouts on screen
 * at once (author-enforced; not policed by this component).
 */
export const Callout: React.FC<{
  from: {x: number; y: number}; // the anchor point on the subject
  to: {x: number; y: number}; // where the leader line ends / the chip sits
  label: string;
  startFrame: number;
  accent?: string;
  style?: React.CSSProperties;
}> = ({from, to, label, startFrame, accent = theme.signalAccent, style}) => {
  const frame = useCurrentFrame();
  if (frame < startFrame) return null;

  // One 90° bend: pick the axis with more travel to leave the anchor on first.
  const bend = Math.abs(to.x - from.x) >= Math.abs(to.y - from.y) ? {x: to.x, y: from.y} : {x: from.x, y: to.y};

  const toBend = {x: bend.x - from.x, y: bend.y - from.y};
  const bendLen = Math.hypot(toBend.x, toBend.y) || 1;
  const standoffPoint = {
    x: from.x + (toBend.x / bendLen) * Math.min(STANDOFF, bendLen),
    y: from.y + (toBend.y / bendLen) * Math.min(STANDOFF, bendLen),
  };

  const d = `M ${standoffPoint.x} ${standoffPoint.y} L ${bend.x} ${bend.y} L ${to.x} ${to.y}`;
  const drawP = interpolate(frame, [startFrame, startFrame + DRAW_DUR], [0, 1], clamp);
  const dotOpacity = interpolate(frame, [startFrame, startFrame + 6], [0, 1], clamp);

  return (
    <svg
      style={{position: 'absolute', inset: 0, overflow: 'visible', pointerEvents: 'none', ...style}}
      width="100%"
      height="100%"
    >
      <circle cx={from.x} cy={from.y} r={3} fill={accent} opacity={dotOpacity} />
      <path
        d={d}
        fill="none"
        stroke={theme.ink}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={100}
        strokeDasharray={100}
        strokeDashoffset={100 * (1 - drawP)}
      />
      <foreignObject x={to.x} y={to.y - 20} width={1} height={1} style={{overflow: 'visible'}}>
        <TextIn startFrame={startFrame + CHIP_STAGGER}>
          <div
            style={{
              display: 'inline-block',
              whiteSpace: 'nowrap',
              padding: '12px 16px',
              borderRadius: 4,
              background: `${theme.base}EB`, // base @ ~92% opacity
              color: theme.ink,
              fontSize: theme.type.label.fontSize,
              fontWeight: theme.type.label.fontWeight,
            }}
          >
            {label}
          </div>
        </TextIn>
      </foreignObject>
    </svg>
  );
};
