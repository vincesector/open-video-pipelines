import {loadFont as loadDisplay} from '@remotion/google-fonts/SpaceGrotesk';
import {loadFont as loadMono} from '@remotion/google-fonts/JetBrainsMono';

/**
 * THE TYPE PAIRING — the single swap point for the whole block.
 *
 * Space Grotesk (display/UI) + JetBrains Mono (tool calls, filenames, timestamps,
 * terminal, counters). Chosen over Inter, which read as generic at title scale.
 *
 * Space Grotesk has real character (tall x-height, single-storey a, slightly
 * mechanical curves) and is the established register for dark dev tooling, which is
 * literally this video's subject. Weights 300-700.
 *
 * JetBrains Mono is an IDE typeface, so it carries the "this is a real tool" signal
 * the tool-call chips need, and being a true monospace its digits are fixed-width by
 * construction: animated counters cannot shift, no tabular-nums needed.
 *
 * To change the whole video's typography, change these two imports and nothing else.
 * Verified alternatives in @remotion/google-fonts if this ever needs replacing:
 * BricolageGrotesque (more editorial, has an optical-size axis), Chivo + ChivoMono.
 */
export const display = loadDisplay().fontFamily;
export const mono = loadMono().fontFamily;

/** Per-role tracking. Never track the mono: it breaks the fixed-width grid. */
export const tracking = {
  hero: '-0.02em',
  heading: '-0.01em',
  body: '0em',
  caps: '0.08em',
  mono: '0em',
} as const;
