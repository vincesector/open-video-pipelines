/**
 * Design tokens for the HUD overlay kit.
 * Everything is driven off ONE accent colour so a whole video can be
 * re-skinned to a brand by changing `accent`.
 */

export type HudTheme = {
  accent: string;        // neon stroke / glow colour
  accentSoft: string;    // low-alpha version of accent, for wide halos
  glassFill: string;     // interior of chips and panels
  glassStroke: string;   // 1px hairline on glass surfaces
  text: string;
  textDim: string;
  captionShadow: string;
};

const rgba = (hex: string, a: number) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

export const makeTheme = (accent: string): HudTheme => ({
  accent,
  accentSoft: rgba(accent, 0.35),
  glassFill: 'rgba(255, 255, 255, 0.10)',
  glassStroke: 'rgba(255, 255, 255, 0.30)',
  text: '#FFFFFF',
  textDim: 'rgba(255, 255, 255, 0.55)',
  captionShadow: '0 2px 14px rgba(0, 0, 0, 0.65)',
});

/** House palette tokens (style/house.json): accent first, then secondary, highlight, alert. */
export const ACCENTS = {
  accent: '#3FD9B5',
  secondary: '#8C7BFF',
  highlight: '#FFD23F',
  alert: '#FF6B6E',
  white: '#FFFFFF',
} as const;

/**
 * The look is one geometric sans: geometric, very high x-height,
 * single-storey `a`, single-storey `g`, and an ANGLED cut on the top-left of
 * the `t`. That last detail rules Poppins out: its `t` is flat-topped and the
 * difference is visible at caption size. Outfit and Figtree are open-licence
 * faces with those features.
 *
 * display: pill and panel labels, Medium. ~5.7-7.8% of frame width.
 * caption: burned-in subtitles, SemiBold/Bold. ~6.0-6.9% of frame width,
 *          line-height 0.99-1.09 (set solid).
 */
export const FONT_DISPLAY = '"Outfit", "Figtree", system-ui, sans-serif';
export const FONT_CAPTION = '"Outfit", "Figtree", system-ui, sans-serif';

/** @deprecated use FONT_DISPLAY or FONT_CAPTION */
export const FONT_STACK = FONT_DISPLAY;

/**
 * Three-layer glow. Measured falloff off a lime stroke: half-max at ~15px but
 * still 19% of peak at 110px, so it needs a tight core, a mid halo AND a very
 * wide bloom that tints the whole wall. One shadow cannot produce that curve.
 *
 * Use as a `filter`, not a `box-shadow` — drop-shadow follows the element's own
 * alpha and gradient stroke, box-shadow only traces the border box.
 */
export const neonGlowFilter = (accent: string, intensity = 1) =>
  [
    `drop-shadow(0 0 ${14 * intensity}px ${rgba(accent, 0.95)})`,
    `drop-shadow(0 0 ${60 * intensity}px ${rgba(accent, 0.6)})`,
    `drop-shadow(0 0 ${140 * intensity}px ${rgba(accent, 0.45)})`,
  ].join(' ');

/** box-shadow fallback for elements that cannot take a filter. */
export const neonGlow = (accent: string, intensity = 1) =>
  [
    `0 0 ${14 * intensity}px ${rgba(accent, 0.9)}`,
    `0 0 ${60 * intensity}px ${rgba(accent, 0.5)}`,
    `0 0 ${140 * intensity}px ${rgba(accent, 0.3)}`,
  ].join(', ');

export const textGlow = (accent: string, intensity = 1) =>
  [
    `0 0 ${4 * intensity}px ${rgba(accent, 0.8)}`,
    `0 0 ${16 * intensity}px ${rgba(accent, 0.45)}`,
  ].join(', ');

export {rgba};
