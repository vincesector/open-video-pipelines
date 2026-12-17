import { useEffect, useState } from "react";
import { fetchFile } from "../../lib/sync";

export type Word = { text: string; startFrame: number; endFrame: number };
export type Gap = { start: number; end: number };

type WhisperWord = { word?: string; start?: number; end?: number };
type WhisperSegment = { words?: WhisperWord[] };
type WhisperTranscript = { segments?: WhisperSegment[] };

/** Flattens whisper's segment/word tree into one time-sorted list, converting
 * whisper's second-based timestamps to SOURCE frames. */
export const flattenTranscript = (raw: WhisperTranscript, fps: number): Word[] => {
  const words: Word[] = [];
  for (const seg of raw.segments ?? []) {
    for (const w of seg.words ?? []) {
      if (typeof w.start !== "number" || typeof w.end !== "number") continue;
      words.push({
        text: (w.word ?? "").trim(),
        startFrame: Math.round(w.start * fps),
        endFrame: Math.round(w.end * fps),
      });
    }
  }
  words.sort((a, b) => a.startFrame - b.startFrame);
  return words;
};

/** Silences between consecutive words, filtered to a minimum width so two
 * words spoken back-to-back don't count as a "gap" to snap into. */
export const wordGaps = (words: Word[], minGapFrames = 2): Gap[] => {
  const gaps: Gap[] = [];
  for (let i = 0; i < words.length - 1; i += 1) {
    const start = words[i].endFrame;
    const end = words[i + 1].startFrame;
    if (end - start >= minGapFrames) gaps.push({ start, end });
  }
  return gaps;
};

/**
 * Snaps a dragged boundary to the nearest word gap, applying locate_beats.py's
 * own asymmetric padding convention: an "out" boundary (end of a kept beat)
 * leans 200ms into the gap from its start so the breath after speech stays
 * with the following line; an "in" boundary leans back 150ms from the gap's
 * end. Returns `frame` unchanged if there are no gaps to snap to.
 */
export const snapToGap = (frame: number, gaps: Gap[], fps: number, edge: "in" | "out"): number => {
  if (gaps.length === 0) return frame;
  let nearest = gaps[0];
  let bestDist = Infinity;
  for (const g of gaps) {
    const d = frame < g.start ? g.start - frame : frame > g.end ? frame - g.end : 0;
    if (d < bestDist) {
      bestDist = d;
      nearest = g;
    }
  }
  const padFrames = Math.round((edge === "out" ? 0.2 : 0.15) * fps);
  return edge === "out"
    ? Math.min(nearest.start + padFrames, nearest.end)
    : Math.max(nearest.end - padFrames, nearest.start);
};

/**
 * Loads the SOURCE transcript for word-gap snapping in Fase 1. Tries the
 * repaired transcript first (retranscribe_slices.py's output), falls back to
 * the raw one, same fallback `locate_beats.py` itself uses. Returns an empty
 * word list (never throws) if neither exists, so a project that hasn't been
 * transcribed yet still opens; dragging just falls back to freeform.
 */
export const useSourceTranscript = (projectDir: string, fps: number): { words: Word[]; gaps: Gap[]; loading: boolean } => {
  const [words, setWords] = useState<Word[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const tryPaths = ["edit/transcribe/transcript.repaired.json", "edit/transcribe/transcript.json"];
    (async () => {
      for (const path of tryPaths) {
        try {
          const { content } = await fetchFile(projectDir, path);
          if (cancelled) return;
          setWords(flattenTranscript(JSON.parse(content), fps));
          setLoading(false);
          return;
        } catch {
          // try the next candidate
        }
      }
      if (!cancelled) {
        setWords([]);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectDir, fps]);

  return { words, gaps: wordGaps(words), loading };
};
