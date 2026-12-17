import React from 'react';
import {AbsoluteFill, Easing, interpolate, useVideoConfig} from 'remotion';
import {colors, rgba} from '../../lib/brand';
import {Chip, ICON_ASPECT, Sprite, idle, land} from './kit';
import type {FxProps} from './types';

// Hook, layer behind. A finished picture from its first frame: the plan opens headroom above the
// head (a `headroom` event, the picture slid down by `shift`), and a barn on a soft accent halo
// fills that band, its base tucked behind the crown. The two chips carry the claim, so the hook
// reads with the sound off: "Most U.S. farm animals" lands left on `animals`, "Housed in CAFOs"
// lands right on `housed`, and from `out` all three sink behind the head and are gone before
// `to`. Positions below are screen positions; `top` turns them into this layer's own.
export const HookBarn: React.FC<FxProps> = ({from, to, props, f}) => {
  const {width: W, height: H} = useVideoConfig();
  const u = W / 1080;
  const k = (key: string) => props[key] as number;
  const top = (y: number) => (y - ((props.shift as number) ?? 0)) * H;

  const out = k('out');
  const exitDur = Math.max(6, Math.min(12, to - out - 6));
  const sink = (delay: number) =>
    interpolate(f, [out - 2 + delay, out - 2 + delay + exitDur], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.in(Easing.quad),
    });
  const drop = 0.07 * H;

  // Barn: 0.44 of the frame wide, centred in the halo, lower edge behind the crown.
  const barnW = 0.44 * W;
  const barnH = barnW / ICON_ASPECT.barn;
  const haloCy = top(0.172);
  const barnCy = haloCy + 0.004 * H;
  const sBarn = sink(4);
  const bi = idle(f, 1.1, 5 * u, 6 * u, 1.6);
  const grow = interpolate(f, [from, to], [1, 1.04]);
  const hi = idle(f, 2.4, 0, 0, 1);
  // The ring is the outer part of this disc: it peaks at 0.8 of the radius and is gone at the edge.
  const haloD = 0.56 * W;

  const pA = land(f, k('animals'));
  const pU = land(f, k('housed'));
  const sA = sink(0);
  const sU = sink(2);
  const ai = idle(f, 3.2, 6 * u, 9 * u, 1.8);
  const ui = idle(f, 4.6, 6 * u, 9 * u, 1.8);

  return (
    <AbsoluteFill>
      <div
        style={{
          position: 'absolute',
          left: 0.5 * W - haloD / 2,
          top: haloCy - haloD / 2,
          width: haloD,
          height: haloD,
          borderRadius: 999,
          background: `radial-gradient(circle closest-side, ${rgba(colors.base, 0.5)} 0%, ${rgba(colors.base, 0.36)} 57%, ${rgba(colors.accent, 0.8)} 80%, ${rgba(colors.accent, 0)} 100%)`,
          opacity: 1 - sBarn,
          transform: `translateY(${sBarn * drop}px) scale(${1 + 0.03 * hi.r})`,
        }}
      />
      <Sprite
        name="barn"
        w={barnW}
        cx={0.5 * W}
        cy={barnCy}
        opacity={1 - sBarn}
        origin="50% 80%"
        transform={`translate(${bi.x}px, ${bi.y + sBarn * drop}px) rotate(${bi.r}deg) scale(${grow})`}
      />
      <div style={{position: 'absolute', left: 0.185 * W, top: top(0.29), transform: 'translate(-50%, -50%)'}}>
        <Chip text={['Most U.S.', 'farm animals']} size={38} u={u} p={pA} dx={ai.x} dy={ai.y + sA * drop} rot={ai.r} opacity={1 - sA} />
      </div>
      <div style={{position: 'absolute', right: 0.07 * W, top: top(0.272), transform: 'translateY(-50%)'}}>
        <Chip text={['Housed in', 'CAFOs']} accentLast size={38} u={u} p={pU} dx={ui.x} dy={ui.y + sU * drop} rot={ui.r} opacity={1 - sU} />
      </div>
    </AbsoluteFill>
  );
};
