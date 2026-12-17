#!/usr/bin/env python3
"""Score transcript words and pick candidate zoom moments (talking-head only).

This is a MECHANICAL scorer, nothing more. The agent MUST review every pick
against what was actually said and prune false positives (a high score on a
throwaway word, a number that isn't the point of the sentence, etc.) before
these zooms are used in a Remotion comp.

Usage: python3 zoom_picker.py <transcript.json> --layout <layout.json> --fps 30
       --out <zooms.json> [--min-gap 10] [--max-zooms 12]
"""
import argparse
import json
import re
import sys
from pathlib import Path

NUM_RE = re.compile(r"[\d%$]")
NUM_WORDS = {"million", "billion", "thousand"}
REVEAL_WORDS = {"but", "actually", "turns", "out", "here's", "heres", "nobody",
                 "never", "secret", "truth", "problem", "mistake", "wrong", "free", "instantly"}
PUNCT = ".,!?;:\"'()"

def strip_punct(word):
    return word.strip().strip(PUNCT)

def flatten(transcript):
    """Words in time order, each tagged with its segment length and index-in-segment."""
    out = []
    for seg in transcript.get("segments", []):
        seg_words = seg.get("words", [])
        for i, w in enumerate(seg_words):
            out.append({"word": w["word"], "start": w["start"], "end": w["end"], "seg_len": len(seg_words), "idx": i})
    return out

def score_word(w, next_w):
    text = strip_punct(w["word"])
    dur = w["end"] - w["start"]
    score, reasons = 0, []
    checks = [
        (NUM_RE.search(w["word"]) or text.lower() in NUM_WORDS, 5, "number"),
        (text.lower() in REVEAL_WORDS, 4, "reveal"),
        (next_w is not None and (next_w["start"] - w["end"]) > 0.6 and w["seg_len"] <= 8, 3, "punchline"),
        (text[:1].isupper() and w["idx"] > 0 and text.lower() != "i", 2, "proper_noun"),
        (dur > 0.4, 1, "emphasis"),
    ]
    for hit, pts, tag in checks:
        if hit:
            score += pts
            reasons.append(tag)
    return score, reasons

MAX_PHRASE_SPAN = 2.5  # seconds; a zoom holds ~2s, longer merged phrases are useless

def merge_phrases(scored_words):
    """Merge adjacent scored words within 1.0s into one candidate phrase.

    Span-capped at MAX_PHRASE_SPAN: in dense continuous speech nearly every
    word scores >0, and uncapped merging can swallow half the clip into one
    giant phrase. When the cap is reached a new phrase starts.
    """
    phrases = []
    cur = None
    for sw in scored_words:
        if (cur and (sw["start"] - cur["words"][-1]["end"]) <= 1.0
                and (sw["end"] - cur["words"][0]["start"]) <= MAX_PHRASE_SPAN):
            cur["words"].append(sw)
        else:
            if cur:
                phrases.append(cur)
            cur = {"words": [sw]}
    if cur:
        phrases.append(cur)

    out = []
    for p in phrases:
        ws = p["words"]
        anchor = max(ws, key=lambda w: w["score"])
        reasons = sorted({r for w in ws for r in w["reasons"]})
        out.append({
            "phrase": " ".join(w["word"].strip() for w in ws),
            "anchor_word": strip_punct(anchor["word"]),
            "t_start": ws[0]["start"],
            "t_end": ws[-1]["end"],
            "anchor_start": anchor["start"],
            "anchor_end": anchor["end"],
            "score": sum(w["score"] for w in ws),
            "reason": ", ".join(reasons),
        })
    return out

def run_at(runs, t):
    for r in runs:
        if r["start"] <= t <= r["end"]:
            return r
    return None

def main():
    parser = argparse.ArgumentParser(description="Score transcript words and pick candidate zoom moments (mechanical, needs agent review).")
    parser.add_argument("transcript", help="path to transcript.json (word-level)")
    parser.add_argument("--layout", required=True, help="path to layout.json (agent-confirmed runs)")
    parser.add_argument("--fps", type=int, required=True, help="output video fps")
    parser.add_argument("--out", required=True, help="path to write zooms.json")
    parser.add_argument("--min-gap", type=float, default=10.0, help="minimum seconds between accepted zoom anchors")
    parser.add_argument("--max-zooms", type=int, default=12, help="maximum number of zooms to select")
    args = parser.parse_args()

    try:
        transcript = json.loads(Path(args.transcript).read_text())
    except (OSError, json.JSONDecodeError) as e:
        sys.exit(f"error: could not read transcript: {e}")
    try:
        layout = json.loads(Path(args.layout).read_text())
    except (OSError, json.JSONDecodeError) as e:
        sys.exit(f"error: could not read layout: {e}")
    runs = layout.get("runs", [])
    if not runs:
        sys.exit("error: layout.json has no runs")

    words = flatten(transcript)
    scored_words = []
    for i, w in enumerate(words):
        next_w = words[i + 1] if i + 1 < len(words) else None
        score, reasons = score_word(w, next_w)
        if score > 0:
            scored_words.append({**w, "score": score, "reasons": reasons})

    candidates = merge_phrases(scored_words)

    kept = []
    for c in candidates:
        run = run_at(runs, c["anchor_start"])
        if run is not None and run["label"] in ("screenshare", "both"):
            continue
        kept.append(c)

    kept.sort(key=lambda c: (-c["score"], c["t_start"]))
    accepted = []
    for c in kept:
        if len(accepted) >= args.max_zooms:
            break
        if all(abs(c["anchor_start"] - a["anchor_start"]) >= args.min_gap for a in accepted):
            accepted.append(c)

    # Coverage pass: fill >20s gaps inside talking_head runs with the best remaining candidate.
    accepted.sort(key=lambda c: c["anchor_start"])
    remaining = [c for c in kept if c not in accepted]
    i = 0
    while i < len(accepted) - 1 and len(accepted) < args.max_zooms:
        gap = accepted[i + 1]["anchor_start"] - accepted[i]["anchor_start"]
        if gap > 20:
            window = [c for c in remaining if accepted[i]["anchor_start"] < c["anchor_start"] < accepted[i + 1]["anchor_start"] and c["score"] >= 3]
            if window:
                best = max(window, key=lambda c: c["score"])
                accepted.append(best)
                remaining.remove(best)
                accepted.sort(key=lambda c: c["anchor_start"])
                continue
        i += 1

    fps = args.fps
    zooms = []
    for c in accepted:
        peak_start = c["anchor_start"] * fps
        peak_end = c["anchor_end"] * fps + 2 * fps
        zooms.append({
            "phrase": c["phrase"],
            "anchor_word": c["anchor_word"],
            "t_start": round(c["t_start"], 3),
            "t_end": round(c["t_end"], 3),
            "frame_in": round(peak_start - fps),
            "frame_peak_start": round(peak_start),
            "frame_peak_end": round(peak_end),
            "frame_out": round(peak_end + fps),
            "scale": 1.2 if c["score"] >= 8 else 1.12,
            "origin": "50% 40%",
            "reason": c["reason"],
            "score": c["score"],
        })
    zooms.sort(key=lambda z: z["t_start"])

    Path(args.out).write_text(json.dumps(zooms, indent=2))

    print(f"{'t_start':>8}  {'score':>5}  {'scale':>5}  phrase")
    for z in zooms:
        print(f"{z['t_start']:>8.2f}  {z['score']:>5}  {z['scale']:>5}  {z['phrase']}")
    print(f"\n{len(zooms)} zooms selected -> {args.out}")

if __name__ == "__main__":
    main()
