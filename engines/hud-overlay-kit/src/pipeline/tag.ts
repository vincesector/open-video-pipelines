import type {Beat, BeatTag, TWord} from './types';

const NUMBER = /(\$?\d[\d,.]*\s*(%|k|m|b|bn|million|billion|x)?)\b/i;
const LIST_SEP = /,|\band\b|\bor\b/gi;
const DEMO = /\b(click|tap|open|select|go to|type|paste|connect|sign|approve|swipe|drag|screen|dashboard|settings|menu|button)\b/i;
const CONNECTIVE = /^(so|but|and|now|then|which means|that said|the thing is|here'?s|look|okay|right)\b/i;
const CTA = /\b(follow|save|share|link in|check out|try|sign up|download)\b/i;
const EMPHASIS = /\b(never|always|nobody|everyone|the only|literally|actually|the real|huge|massive|zero)\b/i;

/**
 * Tags a beat from its text alone. Deliberately dumb and deterministic — the
 * planner's job is the interesting part, and a rules tagger is inspectable in a
 * way an LLM call is not. Swap in a model call here if you want nuance.
 */
export const tagBeat = (text: string, brands: string[]): BeatTag[] => {
  const t = text.toLowerCase();
  const tags: BeatTag[] = [];

  if (NUMBER.test(text)) tags.push('stat');
  if (brands.some((b) => t.includes(b.toLowerCase()))) tags.push('brand');
  if ((text.match(LIST_SEP) ?? []).length >= 2) tags.push('list');
  if (DEMO.test(text)) tags.push('demo');
  if (CTA.test(text)) tags.push('cta');
  if (EMPHASIS.test(text)) tags.push('emphasis');
  if (CONNECTIVE.test(text.trim())) tags.push('connective');
  if (!tags.length) tags.push('claim');

  return tags;
};

/** Splits word-level whisper output into sentence beats. */
export const buildBeats = (
  words: TWord[],
  brands: string[],
  opts: {maxGap?: number; maxWords?: number} = {},
): Beat[] => {
  const maxGap = opts.maxGap ?? 0.42;
  const maxWords = opts.maxWords ?? 16;
  const groups: TWord[][] = [];
  let cur: TWord[] = [];

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const prev = words[i - 1];
    const endsSentence = prev && /[.?!]$/.test(prev.text);
    const gap = prev ? w.start - prev.end : 0;
    if (cur.length && (endsSentence || gap > maxGap || cur.length >= maxWords)) {
      groups.push(cur);
      cur = [];
    }
    cur.push(w);
  }
  if (cur.length) groups.push(cur);

  return groups.map((g, i) => {
    const text = g.map((w) => w.text).join(' ');
    const start = g[0].start;
    const end = g[g.length - 1].end;
    const tags = tagBeat(text, brands);
    if (i === 0) tags.unshift('hook');
    return {
      index: i,
      start,
      end,
      text,
      words: g,
      tags,
      pace: g.length / Math.max(0.4, end - start),
    };
  });
};
