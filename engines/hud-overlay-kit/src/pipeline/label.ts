import type {Beat, Device} from './types';

/**
 * Deterministic fallback copy for a device.
 *
 * The planner decides WHICH device fires; deciding what three words go inside it
 * is a language job. The right answer is to fill `PlannedBeat.labels` from a
 * model. This exists so the pipeline produces something defensible without one —
 * "first three words of the sentence" makes a poor panel title, which is exactly
 * what the naive version produced.
 *
 * Strategy: score each token and keep the best few in their original order.
 * Numbers and units win, proper nouns win, stopwords and filler are dropped.
 */

const STOP = new Set([
  'a','an','the','and','or','but','so','if','then','than','that','this','these','those',
  'is','are','was','were','be','been','being','am','do','does','did','doing','have','has',
  'had','will','would','can','could','should','may','might','must','of','in','on','at','to',
  'for','from','with','by','about','into','over','after','before','as','it','its','you',
  'your','we','our','they','their','he','she','his','her','i','me','my','here','there',
  'just','also','very','really','actually','literally','like','get','got','one','more',
  'all','not','no','yes','well','now','when','what','which','who','how','why','up','out',
]);

const NUMERIC = /^[$€£]?\d[\d,.]*(%|k|m|b|bn|x)?$/i;
const UNIT = /^(million|billion|thousand|percent|users|traders|days|hours|leverage|fees|volume|stocks|markets|tokens|chains)$/i;

const scoreToken = (raw: string, brands: string[]) => {
  const t = raw.replace(/[.,!?;:]$/, '');
  const l = t.toLowerCase();
  if (!t) return -1;
  if (brands.some((b) => b.toLowerCase() === l)) return 10;
  if (NUMERIC.test(t)) return 9;
  if (UNIT.test(l)) return 6;
  if (/^[A-Z]{2,}$/.test(t)) return 8;              // acronym
  // Stopwords must be rejected BEFORE the capitalisation heuristic, or every
  // sentence-initial "You"/"This"/"Here" scores as a proper noun.
  if (STOP.has(l)) return -1;
  if (/^[A-Z]/.test(t)) return 5;                   // proper noun
  if (l.length >= 7) return 3;
  if (l.length >= 5) return 2;
  return 1;
};

/**
 * A panel TITLE has to read as a phrase, so it takes the best contiguous run of
 * surviving tokens ("17 million transactions"). A pill is a headline and can
 * cherry-pick ("Nimbus 200 US futures") — taking a contiguous run there drags in
 * connective words like "listed" and reads worse.
 */
export const pickLabel = (
  beat: Beat,
  device: Device,
  brands: string[] = [],
): string[] => {
  const max = device === 'neonPanel' ? 3 : device === 'neonPill' ? 4 : 3;
  const tokens = beat.text.split(/\s+/).filter(Boolean);
  const scored = tokens
    .map((t, i) => ({t: t.replace(/[.,!?;:]$/, ''), i, s: scoreToken(t, brands)}))
    .filter((x) => x.s > 0);

  if (!scored.length) return tokens.slice(0, max).map((t) => t.replace(/[.,!?;:]$/, ''));

  if (device === 'neonPanel') {
    // Best contiguous window over the surviving tokens.
    let best = {sum: -1, at: 0};
    for (let i = 0; i + 1 <= scored.length; i++) {
      const win = scored.slice(i, i + max);
      const sum = win.reduce((a, x) => a + x.s, 0) / Math.max(1, max - win.length + 1);
      if (sum > best.sum) best = {sum, at: i};
    }
    return scored.slice(best.at, best.at + max).map((k) => k.t);
  }

  const keep = [...scored]
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, max)
    .sort((a, b) => a.i - b.i);

  return keep.map((k) => k.t);
};

/** Chips are one noun phrase per item. Anything longer is a sentence fragment. */
export const pickChips = (beat: Beat): string[] =>
  beat.text
    .split(/,|\band\b|\bor\b/i)
    .map((s) =>
      s
        .trim()
        .replace(/^(the|a|an|your|you get|all in|it'?s)\s+/i, '')
        .replace(/[.?!]$/, ''),
    )
    .filter((s) => s.length > 1 && s.length <= 22 && s.split(/\s+/).length <= 3);
