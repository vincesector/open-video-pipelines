import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {bodyFamily, colors, markText, rgba} from '../../lib/brand';
import type {FullscreenSceneProps} from '../fullscreen/registry';
import {SMOOTH, SceneBase, enter, idle, tz} from './kit';

// End card. The wordmark from the config, centred on the house base, with an accent line that
// draws to its width; a slow push and a light pass along the line keep it alive. With no
// wordmark only the line is drawn.
export const Endcard: React.FC<FullscreenSceneProps> = ({from, to}) => {
  const f = useCurrentFrame();
  const {width: W, height: H} = useVideoConfig();
  const u = W / 1080;
  const text = markText();
  const push = interpolate(f, [from, to], [1, 1.03]);
  const draw = enter(f, from + 3, 18);
  const float = idle(f, 1.7, 5 * u, 7 * u);
  const pass = (((f - from) / 26) % 1 + 1) % 1;

  return (
    <SceneBase>
      {/* a soft accent light behind the wordmark that breathes in place */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 62% 34% at 50% 46%, ${rgba(colors.accent, 0.5)} 0%, ${rgba(colors.accent, 0)} 100%)`,
          opacity: 0.34 + 0.3 * Math.sin((f - from) / 6.4) + 0.1 * Math.sin((f - from) / 2.9),
        }}
      />
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', paddingBottom: 0.08 * H, transform: `scale(${push})`}}>
        <div
          style={{
            ...SMOOTH,
            display: 'inline-flex',
            flexDirection: 'column',
            alignItems: 'stretch',
            minWidth: text ? undefined : 0.4 * W,
            transform: tz(`translate(${float.x}px, ${float.y}px)`),
          }}
        >
          {text ? (
            <div
              style={{
                fontFamily: bodyFamily,
                fontWeight: 800,
                fontSize: 62 * u,
                lineHeight: 1.2,
                letterSpacing: 2 * u,
                color: colors.text,
                whiteSpace: 'nowrap',
                textAlign: 'center',
              }}
            >
              {text}
            </div>
          ) : null}
          <div style={{position: 'relative', height: 6 * u, marginTop: 18 * u, borderRadius: 999, overflow: 'hidden', transformOrigin: '0% 50%', transform: `scaleX(${draw})`}}>
            <div style={{position: 'absolute', inset: 0, backgroundColor: colors.accent}} />
            <div
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                width: '22%',
                left: `${pass * 122 - 22}%`,
                background: `linear-gradient(90deg, ${rgba(colors.text, 0)} 0%, ${rgba(colors.text, 0.9)} 50%, ${rgba(colors.text, 0)} 100%)`,
              }}
            />
          </div>
        </div>
      </AbsoluteFill>
    </SceneBase>
  );
};
