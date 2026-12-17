// STYLE B — "Grainy Gradient Premium" (locked).
// Deep indigo / violet / magenta with a warm amber glow; moody, cinematic, premium.
// Swapping the look later should mean editing ONLY this file.

export const theme = {
  // --- palette (dark base: this style is a night-register look) ---
  base: '#150E2E', // deep indigo field
  baseDeep: '#0B0719', // darkest indigo, for vignettes / ground
  ink: '#F2EEFF', // near-white lavender — text, strokes
  structure1: '#3A2A63', // violet, closest to base
  structure2: '#5B3F8F',
  structure3: '#8257C4', // lightest violet, closest to accent
  signalAccent: '#FFA23C', // AMBER — "look here". The only warm hue.
  counterAccent: '#F2569E', // magenta — comparison "B" side only

  // --- type scale (screen-space; text never scales with the camera) ---
  type: {
    h1: {fontSize: 84, fontWeight: 700, letterSpacing: '-0.02em'},
    h2: {fontSize: 48, fontWeight: 600, letterSpacing: '-0.01em'},
    heroNumber: {fontSize: 170, fontWeight: 700, letterSpacing: '-0.02em'},
    label: {fontSize: 30, fontWeight: 500},
    overline: {fontSize: 24, fontWeight: 600, letterSpacing: '0.08em'},
    tick: {fontSize: 22, fontWeight: 400, opacity: 0.7},
  },

  // --- layout ---
  safeArea: {left: 120, right: 120, top: 90, bottom: 90},
} as const;

export type Theme = typeof theme;
