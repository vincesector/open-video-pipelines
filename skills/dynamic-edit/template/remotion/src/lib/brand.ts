import {continueRender, delayRender, staticFile} from 'remotion';
import type {CSSProperties} from 'react';
import {getAvailableFonts} from '@remotion/google-fonts';
// Written into the project by the scaffold step: the merged output of
// `python3 scripts/lib/vp_config.py --json` (style/house.json + the user config).
// The template ships `{}`, so a project that skipped the scaffold still renders
// with the house defaults below.
import brandJson from '../../brand.json';

/** brand.json `captions.case`. Empty: each caption component keeps its house case. */
export type CaptionCase = '' | 'sentence' | 'lower' | 'upper' | 'title';

export type Brand = {
  brand: {name: string; wordmark: string; logo: string; icons_dir: string; kit_status: string};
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
  /** Safe margins in px at 1920x1080; components scale them to the frame. */
  layout: {safe_margin_16x9: {x: number; y: number}; headline_max_words: number};
  /** Empty values keep the house look: each component's own case, the accent colour, no line cap. */
  captions: {style: string; case: CaptionCase; highlight_color: string; max_words_per_line: number};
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
  brand: {name: '', wordmark: '', logo: '', icons_dir: '', kit_status: ''},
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
  layout: {safe_margin_16x9: {x: 120, y: 80}, headline_max_words: 8},
  captions: {style: '', case: '', highlight_color: '', max_words_per_line: 0},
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

const DISPLAY_FALLBACK = 'Impact, "Arial Black", sans-serif';
const EMPHASIS_FALLBACK = 'Georgia, serif';

// CSS stacks for the four brand faces. They start from the brand.json names and are reassigned to the
// family name the @remotion/google-fonts module registers once it has loaded, before the first frame
// (the load holds the render). The two differ for some fonts: "Source Sans 3" registers as
// "Source Sans Three". Read them at render time, never copy them into a module-level constant.
export let displayFamily = stack(fonts.display, DISPLAY_FALLBACK);
export let bodyFamily = stack(fonts.body);
export let captionFamily = stack(fonts.caption);
export let emphasisFamily = stack(fonts.emphasis, EMPHASIS_FALLBACK);

type Role = keyof Brand['fonts'];
type FontStatus = {role: Role; name: string; family: string; style: string; error: string};
const fontStatus: FontStatus[] = [];

/**
 * Loads a Google font by its brand.json name and holds the render until it is ready, so fitText()
 * and the first frame never measure a fallback. Weights and styles the font does not have are
 * dropped (no italic: upright). A name that is not a Google font is recorded as missing.
 */
const loadByName = (role: Role, style: 'normal' | 'italic', weights: string[], setFamily: (family: string) => void) => {
  const name = fonts[role];
  const status: FontStatus = {role, name, family: name, style, error: ''};
  fontStatus.push(status);
  const entry = getAvailableFonts().find((f) => f.fontFamily.toLowerCase() === name.toLowerCase());
  if (!entry) {
    status.error = 'not a Google font known to @remotion/google-fonts';
    console.error(`brand.ts: fonts.${role} "${name}" ${status.error}`);
    return;
  }
  const handle = delayRender(`font ${name}`);
  entry
    .load()
    .then((font) => {
      const info = font.getInfo();
      status.family = info.fontFamily;
      setFamily(info.fontFamily);
      const st = info.fonts[style] ? style : 'normal';
      status.style = st;
      const have = Object.keys(info.fonts[st] ?? {});
      const ws = weights.filter((w) => have.includes(w));
      const load = font.loadFont as unknown as (
        s: string,
        o: {weights: string[]; subsets: string[]},
      ) => {waitUntilDone: () => Promise<unknown>};
      return load(st, {weights: ws.length ? ws : have, subsets: ['latin']}).waitUntilDone();
    })
    .catch((e: unknown) => {
      status.error = e instanceof Error ? e.message : String(e);
      console.error(`brand.ts: fonts.${role} "${name}" failed to load: ${status.error}`);
    })
    .finally(() => continueRender(handle));
};

loadByName('display', 'normal', ['400', '700'], (f) => (displayFamily = stack(f, DISPLAY_FALLBACK)));
loadByName('body', 'normal', ['400', '500', '700', '800'], (f) => (bodyFamily = stack(f)));
// 600: kits that ask for a semi-bold caption (brand/example).
loadByName('caption', 'normal', ['400', '600', '700'], (f) => (captionFamily = stack(f)));
loadByName('emphasis', 'italic', ['400'], (f) => (emphasisFamily = stack(f, EMPHASIS_FALLBACK)));

/**
 * One line per brand face that is not loaded in the document, naming the font. Empty when all four
 * resolved. Call it while rendering a frame (the loads hold the render, so they have settled by then).
 * Pass the stacks as the caller imported them to also check they name the loaded family.
 */
export const missingFonts = (stacks?: Record<Role, string>): string[] =>
  fontStatus.flatMap((s) => {
    let face: FontFace | undefined;
    document.fonts.forEach((f) => {
      if (!face && f.family.replace(/^["']|["']$/g, '') === s.family && f.style === s.style && f.status === 'loaded') face = f;
    });
    const what = `fonts.${s.role} "${s.name}" (${s.style})`;
    if (s.error || !face || !document.fonts.check(`${s.style} ${face.weight} 40px "${s.family}"`)) {
      return [`${what} did not load: ${s.error || `no loaded face named "${s.family}"`}`];
    }
    if (stacks && !stacks[s.role].startsWith(`"${s.family}"`)) {
      return [`${what} loaded as "${s.family}" but the CSS stack is ${stacks[s.role]}`];
    }
    return [];
  });

// brand.json `captions`. The house look is the empty block: each component passes its own case.
const CASE: Record<Exclude<CaptionCase, ''>, CSSProperties['textTransform']> = {
  // Transcripts arrive in sentence case, so "sentence" keeps the words as written.
  sentence: 'none',
  lower: 'lowercase',
  upper: 'uppercase',
  title: 'capitalize',
};
export const captionCase = (houseCase: CSSProperties['textTransform']) =>
  brand.captions.case ? CASE[brand.captions.case] ?? houseCase : houseCase;
/** Colour of the emphasised caption word: `captions.highlight_color`, else the accent. */
export const captionHighlight = brand.captions.highlight_color || colors.accent;

/** Splits caption words into lines of at most `captions.max_words_per_line` (one line when unset). */
export const captionLines = <T,>(words: T[]): T[][] => {
  const n = brand.captions.max_words_per_line;
  if (!(n > 0) || words.length <= n) return [words];
  const out: T[][] = [];
  for (let i = 0; i < words.length; i += n) out.push(words.slice(i, i + n));
  return out;
};

/** A brand kit folder is merged into brand.json (vp_config brand.kit_status "configured"). */
export const kitActive = brand.brand.kit_status === 'configured';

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
