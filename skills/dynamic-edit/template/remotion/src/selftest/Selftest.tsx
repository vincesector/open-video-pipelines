import React, {useLayoutEffect, useRef} from 'react';
import {AbsoluteFill, cancelRender, useCurrentFrame} from 'remotion';
import {KineticCaption, type KineticGroup} from '../lib/KineticCaption';
import {LogoCard} from '../lib/LogoCard';
import {SceneTransition} from '../lib/SceneTransition';
import {
  bodyFamily,
  brand,
  captionFamily,
  colors,
  displayFamily,
  emphasisFamily,
  kitActive,
  logoSrc,
  markText,
  missingFonts,
  rgba,
  shape,
} from '../lib/brand';
import {punchScale} from '../lib/punchIn';

// 5 s at 30 fps. Proves the house look (or the brand kit, when one is configured) end to end with the
// template's own components: gradient plate from the brand colours, brand mark card, display-font
// headline, a word-timed kinetic caption with an emphasis word, one punch-in at 2 s and a fade+blur to
// an end frame at 4 s. Fails the render, naming the font, when a brand face did not load or the caption
// is not drawn in the caption face.
export const SELFTEST_FRAMES = 150;

const kitName = brand.brand.name.trim();
const groups: KineticGroup[] = [
  {
    from: 14,
    to: 104,
    // A kit render says so in its own faces; the corner label names the kit.
    words: kitActive
      ? ['Brand', 'kit', 'is', 'working'].map((w, i) => ({w, at: 14 + i * 12, emphasis: w === 'Brand'}))
      : ['This', 'is', 'the', 'house', 'look', 'working'].map((w, i) => ({w, at: [14, 22, 30, 38, 52, 64][i], emphasis: w === 'house'})),
  },
];

// WCAG contrast of two sRGB colours given as 0..1 channels.
const channels = (hex: string) => {
  const h = hex.replace('#', '');
  const f = h.length === 3 ? h.replace(/./g, '$&$&') : h.slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) / 255);
};
const luminance = (c: number[]) =>
  c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// The accent orb sits behind the accent "PASS". The house colours are fixed and measure over 6:1 at 0.35.
// A kit's are not known in advance, so its orb is the strongest that keeps the accent at 4.5:1 on the
// orb's centre over either background colour (the worst case; the word sits off centre).
const orbAlpha = (() => {
  if (!kitActive) return 0.35;
  const acc = channels(colors.accent);
  for (let a = 0.35; a > 0.001; a -= 0.05) {
    const mixed = [colors.base, colors.panel].map((bg) => channels(bg).map((c, i) => c + (acc[i] - c) * a));
    if (mixed.every((m) => ratio(acc, m) >= 4.5)) return a;
  }
  return 0;
})();

const END_FROM = 112;
const END_FRAMES = 12;
// Every caption word is up between these frames (the last lands at 64 in the house look, 50 in a kit's).
const CAPTION_CHECK = [66, 100];

const firstFamily = (stack: string) => stack.split(',')[0].trim().replace(/^["']|["']$/g, '');

// The caption word "is" must be drawn in fonts.caption: its computed family starts with the loaded caption
// family, and a face of that family at the computed weight and style is loaded. Reads the DOM only.
const captionFontProblem = (root: HTMLElement | null): string => {
  const word = Array.from(root?.querySelectorAll('span') ?? []).find((s) => s.children.length === 0 && s.textContent === 'is');
  if (!word) return 'no caption word "is" on screen';
  const cs = getComputedStyle(word);
  const want = firstFamily(captionFamily);
  if (firstFamily(cs.fontFamily) !== want) return `the caption is set in ${cs.fontFamily}, not fonts.caption "${want}"`;
  let face: FontFace | undefined;
  document.fonts.forEach((f) => {
    const [lo, hi = lo] = f.weight.split(' ').map(Number);
    const w = Number(cs.fontWeight);
    if (!face && firstFamily(f.family) === want && f.style === cs.fontStyle && f.status === 'loaded' && w >= lo && w <= hi) face = f;
  });
  return face ? '' : `no loaded "${want}" face at weight ${cs.fontWeight} ${cs.fontStyle}; the caption would fall back`;
};

export const Selftest: React.FC = () => {
  const frame = useCurrentFrame();
  const captionRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (frame < CAPTION_CHECK[0] || frame > CAPTION_CHECK[1]) return;
    const problem = captionFontProblem(captionRef.current);
    if (problem) cancelRender(new Error(`Selftest: caption font check failed at frame ${frame}: ${problem}`));
  }, [frame]);
  const scale = punchScale(frame, [{at: 60, hold: 20, preset: 'standard'}]);
  const t = Math.min(1, Math.max(0, (frame - END_FROM) / END_FRAMES));
  const mainOpacity = 1 - t;
  const mainBlur = t * shape.transition.blur;
  // Same test LogoCard's BrandMark uses to draw anything.
  const hasMark = logoSrc() !== null || markText() !== '';
  const missing = missingFonts({display: displayFamily, body: bodyFamily, caption: captionFamily, emphasis: emphasisFamily});
  if (missing.length) {
    throw new Error(`Selftest: brand font not loaded. ${missing.join('; ')}`);
  }
  const label = kitActive ? (kitName ? `BRAND KIT: ${kitName}` : 'BRAND KIT ACTIVE') : hasMark ? '' : 'HOUSE DEFAULT, NO BRAND SET';

  return (
    <AbsoluteFill style={{backgroundColor: colors.base}}>
      <AbsoluteFill style={{opacity: mainOpacity, filter: mainBlur > 0.05 ? `blur(${mainBlur}px)` : undefined}}>
        <AbsoluteFill
          style={{
            transform: `scale(${scale})`,
            background: `radial-gradient(ellipse at 70% 30%, ${rgba(colors.accent, orbAlpha)} 0%, transparent 55%), radial-gradient(ellipse at 20% 90%, ${rgba(colors.secondary, 0.3)} 0%, transparent 60%), linear-gradient(135deg, ${colors.base} 0%, ${colors.panel} 100%)`,
          }}
        />
        <div
          style={{
            position: 'absolute',
            right: 120,
            top: 160,
            width: 760,
            textAlign: 'right',
            fontFamily: displayFamily,
            fontSize: 150,
            lineHeight: 1,
            textTransform: 'uppercase',
            color: colors.text,
            textShadow: shape.shadow.kinetic_text,
          }}
        >
          Selftest <span style={{color: colors.accent}}>pass</span>
        </div>
        <AbsoluteFill ref={captionRef}>
          <KineticCaption groups={groups} side="left" />
        </AbsoluteFill>
        {/* after the caption so its scrim never washes the label or the mark out */}
        {label ? (
          <div
            style={{
              position: 'absolute',
              left: 120,
              top: 80,
              fontFamily: bodyFamily,
              fontWeight: 500,
              fontSize: 26,
              letterSpacing: 3,
              textTransform: 'uppercase',
              color: colors.muted,
            }}
          >
            {label}
          </div>
        ) : null}
        {/* Opening bug: lower left on the safe margin, the first two seconds, part of frame zero. About 0.4 of
            the opening lockup it replaces (a wide wordmark is width-capped at about 112 px tall). Gone long
            before the end card's mark, so the two never show together. */}
        <LogoCard
          logos={[]}
          from={0}
          to={60}
          inFrames={0}
          side="left"
          anchor="left"
          x={brand.layout.safe_margin_16x9.x / 1920}
          y={0.9}
          size={0.045}
        />
      </AbsoluteFill>
      <SceneTransition
        event={{type: 'scene', from: END_FROM, to: SELFTEST_FRAMES + 60, comp: 'selftest', transitionFrames: END_FRAMES}}
      >
        <AbsoluteFill
          style={{
            background: `linear-gradient(135deg, ${colors.panel} 0%, ${colors.base} 100%)`,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <LogoCard logos={[]} from={END_FROM - 1} to={SELFTEST_FRAMES + 60} x={0.5} y={0.4} />
          {/* below the mark; alone, centred in the frame */}
          <div
            style={{
              position: hasMark ? 'absolute' : 'relative',
              top: hasMark ? '56%' : undefined,
              width: '100%',
              textAlign: 'center',
              fontFamily: displayFamily,
              fontSize: 90,
              textTransform: 'uppercase',
              color: colors.accent,
            }}
          >
            End frame
          </div>
        </AbsoluteFill>
      </SceneTransition>
    </AbsoluteFill>
  );
};
