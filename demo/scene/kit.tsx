import React from 'react';
import {AbsoluteFill, Easing, Img, interpolate, staticFile} from 'remotion';
import {bodyFamily, colors, emphasisFamily, markText, rgba, shape} from '../../lib/brand';

// ---------------------------------------------------------------------------------------
// Timing helpers. Everything is a pure function of the frame.
// ---------------------------------------------------------------------------------------

const CLAMP = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

/** Enter curve: cubic-bezier(0.22, 1, 0.36, 1). No overshoot. */
export const EASE = Easing.bezier(0.22, 1, 0.36, 1);
export const EASE_IN_OUT = Easing.inOut(Easing.cubic);

/** An enter starts this many frames before its word, so it reads as landed 2 to 3 frames before it. */
export const LEAD = 8;
export const ENTER = 14;
export const STAGGER = 4;

export const ramp = (f: number, a: number, b: number): number => interpolate(f, [a, b], [0, 1], CLAMP);
export const enter = (f: number, start: number, dur = ENTER): number =>
  interpolate(f, [start, start + dur], [0, 1], {...CLAMP, easing: EASE});
/** 0 to 1 enter for an element that belongs to the word starting at `word`. */
export const land = (f: number, word: number, dur = ENTER): number => enter(f, word - LEAD, dur);
/** 1 to 0 over the last `dur` frames before `to`. */
export const fadeOut = (f: number, to: number, dur = 10): number =>
  interpolate(f, [to - dur, to - 1], [1, 0], {...CLAMP, easing: Easing.in(Easing.quad)});
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * Continuous idle: two incommensurate sinusoids per axis, so nothing parks after it lands.
 * Returns offsets in the units of the amplitudes passed in (px for x and y, degrees for rot).
 */
export const idle = (f: number, seed: number, ampX: number, ampY: number, rot = 0) => ({
  x: ampX * (0.62 * Math.sin(f / 13.7 + seed * 1.9) + 0.38 * Math.sin(f / 23.3 + seed * 4.1)),
  y: ampY * (0.62 * Math.sin(f / 11.3 + seed * 2.7) + 0.38 * Math.sin(f / 19.1 + seed * 0.7)),
  r: rot * (0.6 * Math.sin(f / 15.9 + seed * 3.3) + 0.4 * Math.sin(f / 27.7 + seed * 1.3)),
});

/** Slow moves on text need their own compositor layer or the glyphs shimmer. */
export const SMOOTH: React.CSSProperties = {willChange: 'transform', backfaceVisibility: 'hidden'};
export const tz = (t: string): string => `${t} translateZ(0)`;

// ---------------------------------------------------------------------------------------
// Generated images. Every object or icon on screen is loaded through this one map, so an
// entry can be replaced by another component with the same props without touching a scene.
// ---------------------------------------------------------------------------------------

export type IconName =
  | 'barn'
  | 'cow'
  | 'pile'
  | 'lagoon'
  | 'field'
  | 'mound'
  | 'microbe_a'
  | 'microbe_b'
  | 'gas_puff'
  | 'gas_plume';

/**
 * `size` is the side of the square box the image is fitted into (contain, centred).
 * `tint` paints the image's alpha with one flat colour (used for the white gas images).
 */
export type IconProps = {size: number; tint?: string};

/** Width over height of each trimmed image, for layout maths. */
export const ICON_ASPECT: Record<IconName, number> = {
  barn: 1.416,
  cow: 1.298,
  pile: 1.607,
  lagoon: 2.076,
  field: 1.996,
  mound: 1.987,
  microbe_a: 1.796,
  microbe_b: 0.991,
  gas_puff: 1.328,
  gas_plume: 0.498,
};

const imageIcon = (name: IconName): React.FC<IconProps> => {
  const src = staticFile(`demo/${name}.png`);
  const Comp: React.FC<IconProps> = ({size, tint}) => {
    if (!tint) {
      return <Img src={src} style={{width: size, height: size, objectFit: 'contain', display: 'block'}} />;
    }
    const mask = `url(${src})`;
    return (
      <div style={{width: size, height: size, position: 'relative', isolation: 'isolate'}}>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: tint,
            WebkitMaskImage: mask,
            maskImage: mask,
            WebkitMaskSize: 'contain',
            maskSize: 'contain',
            WebkitMaskRepeat: 'no-repeat',
            maskRepeat: 'no-repeat',
            WebkitMaskPosition: 'center',
            maskPosition: 'center',
          }}
        />
        {/* the white image multiplied over its own tinted alpha: the tint keeps the image's soft shading */}
        <Img
          src={src}
          style={{position: 'absolute', inset: 0, width: size, height: size, objectFit: 'contain', mixBlendMode: 'multiply'}}
        />
      </div>
    );
  };
  return Comp;
};

export const ICONS: Record<IconName, React.FC<IconProps>> = {
  barn: imageIcon('barn'),
  cow: imageIcon('cow'),
  pile: imageIcon('pile'),
  lagoon: imageIcon('lagoon'),
  field: imageIcon('field'),
  mound: imageIcon('mound'),
  microbe_a: imageIcon('microbe_a'),
  microbe_b: imageIcon('microbe_b'),
  gas_puff: imageIcon('gas_puff'),
  gas_plume: imageIcon('gas_plume'),
};

export const Icon: React.FC<IconProps & {name: IconName}> = ({name, size, tint}) => {
  const Comp = ICONS[name];
  return <Comp size={size} tint={tint} />;
};

/**
 * An icon placed by the centre of its drawn content: `w` is the content width in px, the
 * height follows from the image's aspect. `transform` and `opacity` animate it.
 */
export const Sprite: React.FC<{
  name: IconName;
  w: number;
  cx: number;
  cy: number;
  tint?: string;
  opacity?: number;
  transform?: string;
  origin?: string;
}> = ({name, w, cx, cy, tint, opacity = 1, transform, origin}) => {
  const a = ICON_ASPECT[name];
  const side = Math.max(w, w / a);
  return (
    <div
      style={{
        position: 'absolute',
        left: cx - side / 2,
        top: cy - side / 2,
        width: side,
        height: side,
        opacity,
        transform,
        transformOrigin: origin ?? '50% 50%',
        willChange: 'transform',
      }}
    >
      <Icon name={name} size={side} tint={tint} />
    </div>
  );
};

// ---------------------------------------------------------------------------------------
// UI pieces (code: text, chips, cards, lines).
// ---------------------------------------------------------------------------------------

/** Card surface from the shape tokens: panel fill, one uniform border all round. */
export const cardSurface = (u: number, stroke: string, radiusMul = 1.6, fillAlpha = shape.card.fill_alpha): React.CSSProperties => ({
  backgroundColor: rgba(colors.panel, fillAlpha),
  border: `${shape.card.stroke * u}px solid ${stroke}`,
  borderRadius: shape.card.radius * radiusMul * u,
  boxShadow: shape.shadow.label,
  boxSizing: 'border-box',
});

/**
 * Pill chip. `p` is its 0 to 1 enter; it rises by the card enter offset and fades up. `text` may be
 * a list of lines (centred, a stacked pill); `accentLast` sets the last line in the accent colour.
 */
export const Chip: React.FC<{
  text: string | string[];
  u: number;
  p: number;
  stroke?: string;
  fill?: string;
  color?: string;
  size?: number;
  dx?: number;
  dy?: number;
  rot?: number;
  opacity?: number;
  accentLast?: boolean;
}> = ({text, u, p, stroke = colors.accent, fill, color = colors.text, size = 34, dx = 0, dy = 0, rot = 0, opacity = 1, accentLast = false}) => {
  const lines = Array.isArray(text) ? text : [text];
  return (
    <div
      style={{
        ...SMOOTH,
        display: 'inline-block',
        whiteSpace: 'nowrap',
        textAlign: 'center',
        opacity: p * opacity,
        transform: tz(`translate(${dx}px, ${dy + (1 - p) * shape.card.enter_offset * u}px) rotate(${rot}deg) scale(${lerp(0.94, 1, p)})`),
        backgroundColor: fill ?? rgba(colors.panel, shape.card.fill_alpha),
        border: `${shape.card.stroke * u}px solid ${stroke}`,
        borderRadius: lines.length > 1 ? size * 0.9 * u : 999,
        boxShadow: shape.shadow.label,
        padding: `${size * 0.36 * u}px ${size * 0.62 * u}px`,
        fontFamily: bodyFamily,
        fontWeight: 700,
        fontSize: size * u,
        lineHeight: 1.1,
        letterSpacing: -0.2 * u,
        color,
      }}
    >
      {lines.map((line, i) => (
        <div key={line} style={accentLast && i === lines.length - 1 && lines.length > 1 ? {color: colors.accent} : undefined}>
          {line}
        </div>
      ))}
    </div>
  );
};

export type Seg = string | {em: string};

/** One line of mixed text: plain segments in the body face, `{em}` segments in the italic serif accent. */
export const Rich: React.FC<{segs: Seg[]}> = ({segs}) => (
  <>
    {segs.map((s, i) =>
      typeof s === 'string' ? (
        <span key={i}>{s}</span>
      ) : (
        <span
          key={i}
          style={{
            fontFamily: emphasisFamily,
            fontStyle: 'italic',
            fontWeight: 400,
            color: colors.accent,
            fontSize: `${shape.text.emphasis_scale}em`,
            lineHeight: 0.8,
            letterSpacing: 0,
          }}
        >
          {s.em}
        </span>
      ),
    )}
  </>
);

export type HeadlineBeat = {at: number; segs: Seg[]};

/**
 * Scene headline, top-left under the wordmark. Each beat replaces the previous one with a
 * crossfade plus a slight blur; `at` is the frame the change starts (the first beat is
 * already there when the scene opens).
 */
export const Headline: React.FC<{beats: HeadlineBeat[]; f: number; W: number; H: number}> = ({beats, f, W, H}) => {
  const u = W / 1080;
  const drift = idle(f, 5.3, 5 * u, 4 * u);
  return (
    <div style={{position: 'absolute', left: 0.06 * W, top: 0.075 * H, width: 0.8 * W, height: 0.1 * H}}>
      {beats.map((b, i) => {
        const pin = i === 0 ? 1 : enter(f, b.at, 12);
        const pout = i < beats.length - 1 ? enter(f, beats[i + 1].at, 10) : 0;
        const o = pin * (1 - pout);
        if (o <= 0.001) return null;
        const blur = ((1 - pin) * 10 + pout * 10) * u;
        return (
          <div
            key={i}
            style={{
              ...SMOOTH,
              position: 'absolute',
              left: 0,
              top: 0,
              width: '100%',
              opacity: o,
              filter: blur > 0.05 ? `blur(${blur}px)` : undefined,
              transform: tz(`translate(${drift.x}px, ${drift.y + (1 - pin) * 16 * u - pout * 12 * u}px)`),
              fontFamily: bodyFamily,
              fontWeight: 800,
              fontSize: 74 * u,
              lineHeight: 1.12,
              letterSpacing: -1.6 * u,
              color: colors.text,
            }}
          >
            <Rich segs={b.segs} />
          </div>
        );
      })}
    </div>
  );
};

/** Small wordmark, top-left of every scene. Draws nothing when the config has no name. */
export const Wordmark: React.FC<{W: number; H: number}> = ({W, H}) => {
  const u = W / 1080;
  const text = markText();
  if (!text) return null;
  return (
    <div
      style={{
        position: 'absolute',
        left: 0.06 * W,
        top: 0.045 * H,
        transform: 'translateY(-50%)',
        display: 'flex',
        alignItems: 'center',
        gap: 12 * u,
        fontFamily: bodyFamily,
        fontWeight: 700,
        fontSize: 25 * u,
        letterSpacing: 1.5 * u,
        color: rgba(colors.text, 0.86),
      }}
    >
      <div style={{width: 12 * u, height: 12 * u, borderRadius: 999, backgroundColor: colors.accent}} />
      {text}
    </div>
  );
};

// Faint static grain: one small noise tile, rasterised once and repeated. It never moves.
const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' seed='11' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='240' height='240' filter='url(%23n)'/></svg>\")";

/** House base with static depth: gradient, two fixed soft orbs, faint grain, vignette. */
export const SceneBase: React.FC<{children?: React.ReactNode; orbs?: [string, string]}> = ({
  children,
  orbs = [colors.accent, colors.secondary],
}) => (
  <AbsoluteFill
    style={{
      background: `radial-gradient(ellipse at 80% 20%, ${rgba(orbs[0], 0.17)} 0%, transparent 52%), radial-gradient(ellipse at 14% 88%, ${rgba(orbs[1], 0.15)} 0%, transparent 58%), linear-gradient(160deg, ${colors.panel} 0%, ${colors.base} 70%)`,
      overflow: 'hidden',
    }}
  >
    <AbsoluteFill style={{backgroundImage: GRAIN, opacity: 0.07, mixBlendMode: 'overlay'}} />
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse at 50% 46%, transparent ${shape.vignette.inner_pct}%, ${rgba(colors.base, 0.72)} 100%)`,
      }}
    />
    {children}
  </AbsoluteFill>
);
