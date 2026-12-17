import React from 'react';
import {AbsoluteFill, staticFile, useVideoConfig} from 'remotion';

/**
 * Glass that refracts, built from measured technique rather than guesswork.
 *
 * WHY THE BACKDROP IS DRAWN TWICE INSTEAD OF USING backdrop-filter:
 * `backdrop-filter: url(#lens)` does work in current Chromium, but it is fragile
 * in exactly the way a Remotion scene is built: ANY ancestor carrying `filter`
 * (even an identity one), `opacity < 1`, `mask`, `contain`, or its own
 * `backdrop-filter` becomes a "backdrop root" and silently kills it — no error,
 * the element just renders empty. Animating a wrapper's opacity, which is how
 * every entrance in this kit works, is enough to break it.
 * Since we own the whole scene, painting a counter-positioned copy of the plate
 * and running a normal `filter: url()` on that has none of those failure modes
 * and is deterministic. The SVG working group lists this as the sanctioned
 * workaround (w3c/svgwg#1142).
 *
 * WHY THE SCALE IS NEGATIVE: positive displacement pinches (fish-eye). Negative
 * magnifies, which is the Apple lens look. Getting this backwards is the single
 * most common reason a rebuild reads as "warped" instead of "glass".
 *
 * WHY THERE IS NO CHROMATIC ABERRATION BY DEFAULT: the popular implementations
 * run three displacement passes at different scales and screen-blend them. Over
 * a low-detail backdrop that produces coloured speckle rather than refraction —
 * it reads as noise. Enable `dispersion` only over busy plates, and keep it low.
 *
 * The displacement map is SDF-derived (scripts/make_lens_map.py): dead flat in
 * the interior, bending only through the rim bevel. The gradient-stack maps that
 * circulate online ramp across the entire element and shear the middle of the
 * image, which is why they smear.
 */
export const LiquidGlass: React.FC<{
  /** Frame coordinates — needed to counter-position the second plate. */
  x: number;
  y: number;
  width: number;
  height: number;
  radius?: number;
  backdrop: React.ReactNode;
  /** Refraction in px. NEGATIVE magnifies. -30 to -60 reads as glass. */
  strength?: number;
  blur?: number;
  saturate?: number;
  brightness?: number;
  /** Edge colour fringing. 0 = off. 2-6 over detailed plates only. */
  dispersion?: number;
  /** Angle the specular rim catches light from, degrees. */
  lightFrom?: number;
  tint?: string;
  grain?: boolean;
  children?: React.ReactNode;
  style?: React.CSSProperties;
}> = ({
  x,
  y,
  width,
  height,
  radius,
  backdrop,
  strength = -46,
  blur = 3,
  saturate = 1.35,
  brightness = 1.08,
  dispersion = 0,
  lightFrom = 210,
  tint = 'rgba(255,255,255,0.06)',
  grain = true,
  children,
  style,
}) => {
  const {width: fw, height: fh} = useVideoConfig();
  const r = radius ?? height / 2;
  const uid = `${Math.round(x)}x${Math.round(y)}x${Math.round(width)}`;
  const fid = `lens-${uid}`;

  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width,
        height,
        // Keeps the specular blend from reaching layers below this element.
        isolation: 'isolate',
        ...style,
      }}
    >
      <svg width={0} height={0} style={{position: 'absolute'}}>
        {/* The filter region must match the element box exactly. Widening it
            re-bases the filter's coordinate space and feImage's 100% then
            resolves against the REGION, not the element — the map stretches and
            the refraction lands in the wrong place. */}
        <filter
          id={fid}
          x="0"
          y="0"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={staticFile('lens.png')}
            x="0"
            y="0"
            width="100%"
            height="100%"
            preserveAspectRatio="none"
            result="map"
          />
          {dispersion > 0 ? (
            <>
              <feDisplacementMap in="SourceGraphic" in2="map" scale={strength - dispersion} xChannelSelector="R" yChannelSelector="G" />
              <feColorMatrix type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="dR" />
              <feDisplacementMap in="SourceGraphic" in2="map" scale={strength} xChannelSelector="R" yChannelSelector="G" />
              <feColorMatrix type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="dG" />
              <feDisplacementMap in="SourceGraphic" in2="map" scale={strength + dispersion} xChannelSelector="R" yChannelSelector="G" />
              <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="dB" />
              <feBlend in="dR" in2="dG" mode="screen" result="dRG" />
              <feBlend in="dRG" in2="dB" mode="screen" result="disp" />
              <feGaussianBlur in="disp" stdDeviation={blur} />
            </>
          ) : (
            <>
              <feDisplacementMap in="SourceGraphic" in2="map" scale={strength} xChannelSelector="R" yChannelSelector="G" />
              <feGaussianBlur stdDeviation={blur} />
            </>
          )}
        </filter>
      </svg>

      {/* Refracted copy of the plate, clipped to the glass shape. */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: r,
          overflow: 'hidden',
          filter: `url(#${fid}) saturate(${saturate}) brightness(${brightness})`,
        }}
      >
        <div style={{position: 'absolute', left: -x, top: -y, width: fw, height: fh}}>
          <AbsoluteFill>{backdrop}</AbsoluteFill>
        </div>
      </div>

      {/* Milky tint + two-hue inset speculars. Tinting the two lit sides with
          different hues (cool from one side, warm from the other) instead of
          white on all four is what makes it read as a physical object in a lit
          room rather than an outlined rectangle. */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: r,
          background: tint,
          boxShadow: [
            'inset 10px 10px 20px rgba(153,192,255,0.10)',
            'inset 2px 2px 5px rgba(195,218,255,0.20)',
            'inset -10px -10px 20px rgba(229,253,190,0.10)',
            'inset -2px -2px 24px rgba(247,255,226,0.18)',
            'inset 0 1.5px 0.5px rgba(255,255,255,0.45)',
            'inset 0 -1.5px 1px rgba(255,255,255,0.22)',
          ].join(', '),
        }}
      />

      {/* Lit rim: a conic gradient masked to a hairline ring, so the edge is
          bright on one arc and dark elsewhere. A uniform 1px border reads as a
          drawn outline; this reads as light catching an edge. */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: r,
          padding: 1.6,
          pointerEvents: 'none',
          background: `conic-gradient(from ${lightFrom}deg,
            rgba(255,255,255,0.95) 0deg,
            rgba(255,255,255,0.12) 55deg,
            rgba(255,255,255,0.02) 150deg,
            rgba(255,255,255,0.02) 250deg,
            rgba(255,255,255,0.55) 320deg,
            rgba(255,255,255,0.95) 360deg)`,
          // ORDER MATTERS. The `mask` shorthand resets mask-composite to its
          // initial value, so the composite MUST be declared after it. Get this
          // backwards and the conic gradient fills the whole shape instead of a
          // hairline ring — it shows up as a bright diagonal wedge across the
          // element, which looks like a lens flare and is not one.
          mask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
          WebkitMask:
            'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
          maskComposite: 'exclude',
          WebkitMaskComposite: 'xor',
        }}
      />

      {/* Baked grain. Never generate feTurbulence per frame — it re-rolls every
          frame and strobes like TV static instead of sitting still like film. */}
      {grain ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: r,
            pointerEvents: 'none',
            backgroundImage: `url(${staticFile('grain.png')})`,
            backgroundSize: '220px 220px',
            backgroundRepeat: 'repeat',
            mixBlendMode: 'overlay',
            opacity: 0.35,
          }}
        />
      ) : null}

      {children ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
};
