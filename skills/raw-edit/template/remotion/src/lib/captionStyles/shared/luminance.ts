// Accent contrast (global doctrine): relative luminance
// L = 0.2126R + 0.7152G + 0.0722B on LINEARISED sRGB, not raw 0-255 channels
// -- skipping the gamma step is the #1 way this formula gets implemented
// wrong. Each style calls accentOrFallback with its own threshold and
// fallback colour. sussurro and narrador deliberately never call this at
// all; that omission is spec'd, not a bug.

const hexToRgb = (hex: string): {r: number; g: number; b: number} => {
  const m = hex.replace('#', '');
  const full = m.length === 3 ? m.split('').map((c) => c + c).join('') : m;
  return {
    r: parseInt(full.substring(0, 2), 16) || 0,
    g: parseInt(full.substring(2, 4), 16) || 0,
    b: parseInt(full.substring(4, 6), 16) || 0,
  };
};

const rgbToHex = (r: number, g: number, b: number): string => {
  const c = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
};

/** sRGB -> linear, single channel, 0-255 in, 0-1 out. */
export const linearizeChannel = (c: number): number => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};

/** linear (0-1) -> sRGB, single channel, 0-255 out. */
export const delinearizeChannel = (c: number): number => {
  const v = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return v * 255;
};

export const relativeLuminance = (hex: string): number => {
  const {r, g, b} = hexToRgb(hex);
  return 0.2126 * linearizeChannel(r) + 0.7152 * linearizeChannel(g) + 0.0722 * linearizeChannel(b);
};

/** Returns the accent colour if its luminance clears `threshold`, otherwise
 * `fallback`. This is the one call site every style's "Colour" section
 * describes as "Accent L < X falls back to Y". */
export const accentOrFallback = (accent: string, threshold: number, fallback: string): string =>
  relativeLuminance(accent) < threshold ? fallback : accent;

/** Crossfades two hex colours in LINEAR rgb (batida's active-word crossfade
 * spec calls this out explicitly: "crossfades accent to #FFFFFF ... in
 * linear RGB", not the naive sRGB lerp every CSS transition does). */
export const mixColorLinear = (from: string, to: string, t: number): string => {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  const mix = (ca: number, cb: number) =>
    delinearizeChannel(linearizeChannel(ca) * (1 - t) + linearizeChannel(cb) * t);
  return rgbToHex(mix(a.r, b.r), mix(a.g, b.g), mix(a.b, b.b));
};

export const withAlpha = (hex: string, alpha: number): string => {
  const {r, g, b} = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
};
