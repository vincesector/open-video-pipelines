import {continueRender, delayRender, staticFile} from 'remotion';
import {getAvailableFonts} from '@remotion/google-fonts';
// Written into the project by the scaffold step: the merged output of
// `python3 scripts/lib/vp_config.py --json` (style/house.json + the user config).
// The template ships `{}`, so a project that skipped the scaffold still renders
// with the house defaults below.
import brandJson from '../../brand.json';

export type Brand = {
  brand: {name: string; wordmark: string; logo: string; icons_dir: string};
  colors: {
    base: string;
    panel: string;
    text: string;
    muted: string;
    accent: string;
    alert: string;
    secondary: string;
    highlight: string;
  };
  fonts: {display: string; body: string; caption: string; emphasis: string};
  shape: {
    card: {
      radius: number;
      stroke: number;
      fill_alpha: number;
      padding: string;
      gap: number;
      enter_offset: number;
      label_size: number;
      value_size: number;
    };
    shadow: {caption: string; kinetic_text: string; kinetic_mark: string; label: string};
    scrim: {stops: [number, number][]};
    transition: {frames: number; blur: number; settle_scale: number};
    vignette: {inner_pct: number};
    text: {emphasis_scale: number; newest_word_alpha: number; label_alpha: number};
  };
};

// Mirrors style/house.json. Keep the two in step.
const HOUSE: Brand = {
  brand: {name: '', wordmark: '', logo: '', icons_dir: ''},
  colors: {
    base: '#0B0E12',
    panel: '#161B22',
    text: '#F3F5F8',
    muted: '#8B95A3',
    accent: '#3FD9B5',
    alert: '#FF6B6E',
    secondary: '#8C7BFF',
    highlight: '#FFD23F',
  },
  fonts: {display: 'Anton', body: 'Inter', caption: 'Poppins', emphasis: 'Instrument Serif'},
  shape: {
    card: {
      radius: 10,
      stroke: 2,
      fill_alpha: 0.86,
      padding: '20px 26px',
      gap: 22,
      enter_offset: 26,
      label_size: 22,
      value_size: 52,
    },
    shadow: {
      caption: '0 3px 10px rgba(0,0,0,0.92), 0 0 36px rgba(0,0,0,0.7)',
      kinetic_text: '0 3px 22px rgba(0,0,0,0.75)',
      kinetic_mark: 'drop-shadow(0 4px 14px rgba(0,0,0,0.6))',
      label: '0 2px 10px rgba(0,0,0,0.85)',
    },
    scrim: {
      stops: [
        [0, 0.82],
        [28, 0.66],
        [52, 0.28],
        [72, 0],
      ],
    },
    transition: {frames: 10, blur: 18, settle_scale: 1.04},
    vignette: {inner_pct: 55},
    text: {emphasis_scale: 1.22, newest_word_alpha: 0.42, label_alpha: 0.72},
  },
};

const isEmpty = (v: unknown) =>
  v === null ||
  v === undefined ||
  v === '' ||
  (Array.isArray(v) && v.length === 0) ||
  (typeof v === 'object' && !Array.isArray(v) && Object.keys(v as object).length === 0);

// Same rule as vp_config.py: empty values mean "use the house default".
const merge = <T,>(base: T, over: unknown): T => {
  if (typeof base !== 'object' || base === null || Array.isArray(base)) {
    return isEmpty(over) ? base : (over as T);
  }
  const out: Record<string, unknown> = {...(base as Record<string, unknown>)};
  const o = (over ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(o)) {
    if (isEmpty(o[k])) continue;
    out[k] = merge(out[k], o[k]);
  }
  return out as T;
};

export const brand: Brand = merge(HOUSE, brandJson);
export const {colors, fonts, shape} = brand;

/** `#RRGGBB` plus alpha to an rgba() string. */
export const rgba = (hex: string, alpha: number): string => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

const SANS = 'Helvetica, Arial, sans-serif';
export const stack = (name: string, fallback = SANS): string => `"${name}", ${fallback}`;

/**
 * Loads a Google font by its display name and holds the render until it is ready, so
 * fitText() and the first frame never measure a fallback. A name that is not a Google font
 * (an installed system face, say) is used as written.
 */
const loadByName = (name: string, style: 'normal' | 'italic', weights: string[]) => {
  const entry = getAvailableFonts().find((f) => f.fontFamily.toLowerCase() === name.toLowerCase());
  if (!entry) return;
  const handle = delayRender(`font ${name}`);
  entry
    .load()
    .then((font) => {
      const load = font.loadFont as unknown as (
        s: string,
        o?: {weights?: string[]; subsets?: string[]},
      ) => {waitUntilDone: () => Promise<unknown>};
      let loaded;
      try {
        loaded = load(style, {weights, subsets: ['latin']});
      } catch {
        loaded = load(style === 'italic' ? 'normal' : style, {subsets: ['latin']});
      }
      return loaded.waitUntilDone();
    })
    .then(() => continueRender(handle))
    .catch(() => continueRender(handle));
};

loadByName(fonts.body, 'normal', ['400', '700', '800']);
loadByName(fonts.caption, 'normal', ['400', '700']);
loadByName(fonts.emphasis, 'italic', ['400']);

export const bodyFamily = stack(fonts.body);
export const captionFamily = stack(fonts.caption);
export const emphasisFamily = stack(fonts.emphasis, 'Georgia, serif');
export const displayFamily = stack(fonts.display, 'Impact, "Arial Black", sans-serif');

const IMAGE_FILE = /\.(svg|png|jpe?g|webp)$/i;
const toSrc = (l: string) => (/^(https?:|data:|file:)/.test(l) ? l : staticFile(l));

/**
 * Image for the brand mark: `brand.logo`, else `brand.wordmark` when it is an image file.
 * Values are files in public/ (scaffold copies kit assets to public/brand/) or absolute URLs.
 */
export const logoSrc = (): string | null => {
  const {logo, wordmark} = brand.brand;
  if (logo) return toSrc(logo);
  if (wordmark && IMAGE_FILE.test(wordmark)) return toSrc(wordmark);
  return null;
};

export const markText = (): string =>
  brand.brand.wordmark && !IMAGE_FILE.test(brand.brand.wordmark) ? brand.brand.wordmark : brand.brand.name;
