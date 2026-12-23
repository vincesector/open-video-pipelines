#!/usr/bin/env python3
"""Locate script.md beats inside a word-level transcript and propose cut points.

MECHANICAL locator, same philosophy as video-editor/scripts/zoom_picker.py: this
scores and proposes, it never decides. When a beat has more than one plausible
take (a retake), every candidate above the threshold is reported, ranked, with
the top one marked "recommended": true. The agent MUST read every candidate's
stumble_flags (words >1.2s inside the span -- standing rule: whisper hides
stumbles by stretching a neighboring word) before writing edit.json, and pick a
cleaner alternate over the top-ranked one when a stumble is real.

script.md format: `## LABEL` headings, free-text body underneath is the line(s)
the speaker intends to say for that beat. A body line starting with `HEADLINE:` is not
part of the spoken match target -- its remainder is carried through as a
proposed headline string for that beat, for the agent to use or discard.

Usage:
    python3 locate_beats.py <script.md> --transcript <transcript.json>
        --flags <transcript.flags.json> --fps 30 [--out beat-candidates.json]

Boundary snap: target padding is 150ms before the first matched word and 200ms
after the last. Three rules on top of the raw target, found by measuring real
assembled cuts against the source waveform (RMS at every boundary), not just
by reasoning about it:

1. GUARD: padding is clamped to leave a small buffer before it ever touches a
   neighboring word's own timestamp, not clamped flush against it. Landing
   padding exactly AT a neighbor's reported start/end still caught a bit of
   that word's onset/decay, because whisper's word boundary is where it stops
   detecting phonemes, not where the sound actually starts or ends.
2. MINIMUM: if the true gap to the neighboring word is too small to fit even a
   minimum pad, that is a signal THIS CANDIDATE has a bad boundary, not a cue
   to cut tighter. The candidate is marked `in_tight`/`out_tight` and ranked
   below an equally-good candidate that isn't, rather than silently accepting
   a near-zero pad.
3. ROUNDING DIRECTION: seconds are converted to frames with floor() on the in
   point and ceil() on the out point, i.e. always rounding toward MORE
   padding, never less. round()-to-nearest can round a boundary a few
   milliseconds INTO a word it was meant to fully contain.

`text` is derived from whichever words end up fully inside the FINAL
[in_frame, out_frame] range, computed AFTER padding, clamping and frame
rounding -- never from the pre-padding match. `text` is what the panel shows
the user as ground truth for what the cut contains; if it were built from the
match instead, a rounding-clipped final word (e.g. "top." cut a frame short)
would show as complete when the audio isn't. The two must always agree.

GROUND-TRUTHING (--audio): the global transcript's word timestamps (one whisper
pass over the whole take) are typically off by 100-300ms, and turbo models can
embed a pause inside a neighboring word's duration rather than reporting it as
a gap -- see louisedesadeleer/cut-video's field notes, which measured this
independently. Padding computed only from those timestamps is padding from an
approximation. When `--audio` (the source's extracted wav, from transcribe.py's
out-dir) is given, every candidate's four boundary words (prev/first/last/next)
get re-transcribed in an isolated ~1-2s window around each, with
condition-on-previous-text disabled, the same technique retranscribe_slices.py
already uses for flagged windows -- applied here to EVERY kept boundary, not
just ones an audit flagged. An isolated word only overrides the global one when
it matches by text AND agrees within AGREE_S AND isn't sitting on the isolated
slice's own untrusted edge. Any candidate where isolation fails or disagrees
keeps its global timestamp -- never silently trust a shakier number.

Known escalation path if this still isn't enough on some footage: Montreal
Forced Aligner gives ~10-20ms phoneme-level precision with true silences as
explicit intervals, which is a stronger guarantee than any whisper pass. Not
used here -- it needs conda and a multi-minute first-run model download, and
isolated-window ground-truthing plus the padding fixes above should be
measured first. cut-video's own field notes are also the reason NOT to reach
for MFA blindly on retake-heavy footage: on their measurement, forced-aligning
one whisper-collapsed transcription across several spoken retakes smeared a
single instance's timing across takes by 1-6 seconds. MFA is a per-boundary
precision upgrade, not a substitute for picking the right take first.
"""
import argparse
import json
import math
import re
import string
import subprocess
import sys
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts" / "lib"))
import whisper_backend  # noqa: E402

TARGET_PAD_IN_S = 0.150
TARGET_PAD_OUT_S = 0.200
MIN_PAD_S = 0.070  # below this, the pad is not "safe", it's "tight" -- flagged, not forced
STRETCH_THRESHOLD_S = 1.2
NMS_SCORE_THRESHOLD = 0.45
NMS_OVERLAP_MAX = 0.3
WINDOW_SIZE_FACTORS = (0.7, 1.0, 1.4)
REFINE_SLACK_WORDS = 3
TEXT_EPSILON_S = 0.005
BOUNDARY_WINDOW_PAD_S = 0.6  # context around prev/next word when isolating a boundary
BOUNDARY_EDGE_S = 0.20       # untrusted zone near the isolated slice's own edges

# A boundary needs guard + MIN_PAD of real silence to be cuttable at all.
# Measured on real talking-head footage: 174 of 226 inter-word gaps are under 50ms, so
# most word boundaries have NOWHERE to put a blade. Flagging that and cutting
# anyway is how you get a chopped word. Instead we WALK to the nearest gap that
# can actually hold a cut, and accept a slightly longer or shorter beat.
MIN_VIABLE_GAP_S = 0.120     # guard (~0.05) + MIN_PAD (0.070)
MAX_SHIFT_WORDS = 4          # how far to walk looking for a real breath
BOUNDARY_AGREE_S = 0.35      # max disagreement vs. the global timestamp to trust the isolated one
DEFAULT_MODEL = "mlx-community/whisper-large-v3-turbo"

PUNCT = string.punctuation + "…“”‘’«»"


def normalize(word):
    return word.strip().strip(PUNCT).lower()


def parse_script_md(path):
    text = Path(path).read_text()
    beats = []
    current = None
    for line in text.splitlines():
        m = re.match(r"^##\s+(.+?)\s*$", line)
        if m:
            if current is not None:
                beats.append(current)
            current = {"id": m.group(1).strip(), "text_lines": [], "headline": None}
            continue
        if current is None:
            continue
        hm = re.match(r"^HEADLINE:\s*(.+?)\s*$", line.strip())
        if hm:
            current["headline"] = hm.group(1)
            continue
        if line.strip():
            current["text_lines"].append(line.strip())
    if current is not None:
        beats.append(current)
    if not beats:
        sys.exit(f"error: no '## LABEL' beat headings found in {path}")
    for b in beats:
        b["text"] = " ".join(b.pop("text_lines"))
        if not b["text"].strip():
            sys.exit(f"error: beat '{b['id']}' has a heading but no body text to locate")
    return beats


MIN_WORD_DUR_S = 0.03  # a real spoken word always has some duration; this low never does


def load_words(transcript_path):
    """Drops near-zero-duration entries. Whisper occasionally emits these on
    real audio (a dedupe-flagged double timestamp), and reliably emits a run
    of them when it hallucinates a repeating phrase into trailing near-silence
    (observed: 'E aí, eu consigo...' looping with 0-40ms 'words' for the last
    second of a real 91s take). Left in, they corrupt neighbor lookups in
    snap_bounds (a fake zero-gap next word) and get vacuumed into `text` by
    text_in_range's tolerant range check even though they're not real speech."""
    data = json.loads(Path(transcript_path).read_text())
    words = []
    for seg in data.get("segments", []):
        for w in seg.get("words", []):
            if w["end"] - w["start"] < MIN_WORD_DUR_S:
                continue
            words.append({"word": w["word"], "start": w["start"], "end": w["end"]})
    if not words:
        sys.exit(f"error: {transcript_path} has no word-level timestamps")
    return words


def load_stretch_flags(flags_path):
    if flags_path is None:
        return []
    p = Path(flags_path)
    if not p.exists():
        return []
    data = json.loads(p.read_text())
    return [f for f in data.get("flags", []) if f["type"] == "stretched"]


def rolling_windows(norm_words, size):
    """Yield (start_idx, end_idx_exclusive, Counter) for every window of `size`
    words, via true add/remove so the whole pass is O(n)."""
    if size <= 0 or size > len(norm_words):
        return
    counts = Counter(norm_words[:size])
    yield 0, size, Counter(counts)
    for i in range(size, len(norm_words)):
        counts[norm_words[i]] += 1
        left = norm_words[i - size]
        counts[left] -= 1
        if counts[left] == 0:
            del counts[left]
        yield i - size + 1, i + 1, Counter(counts)


def score_window(script_counter, script_len, window_counter):
    common = sum((script_counter & window_counter).values())
    return common / script_len


def find_candidate_windows(script_norm, transcript_norm):
    script_counter = Counter(script_norm)
    script_len = len(script_norm)
    scored = []
    sizes = sorted({max(1, round(script_len * f)) for f in WINDOW_SIZE_FACTORS})
    for size in sizes:
        for start, end, counts in rolling_windows(transcript_norm, size):
            s = score_window(script_counter, script_len, counts)
            if s >= NMS_SCORE_THRESHOLD:
                scored.append((s, start, end))
    scored.sort(key=lambda t: -t[0])

    kept = []
    for s, start, end in scored:
        overlaps = False
        for _, ks, ke in kept:
            inter = max(0, min(end, ke) - max(start, ks))
            union = max(end, ke) - min(start, ks)
            if union > 0 and inter / union > NMS_OVERLAP_MAX:
                overlaps = True
                break
        if not overlaps:
            kept.append((s, start, end))
    kept.sort(key=lambda t: t[1])
    return kept


def refine_span(script_norm, words, norm_words, win_start, win_end):
    """Trim a coarse window down to the exact first/last matched word using a
    LOCAL SequenceMatcher (global matching would jump between repeated takes;
    local, on a small slice around one already-isolated window, is safe)."""
    lo = max(0, win_start - REFINE_SLACK_WORDS)
    hi = min(len(norm_words), win_end + REFINE_SLACK_WORDS)
    local = norm_words[lo:hi]
    sm = SequenceMatcher(None, script_norm, local, autojunk=False)
    blocks = [b for b in sm.get_matching_blocks() if b.size > 0]
    if not blocks:
        return None
    first_idx = lo + blocks[0].b
    last_idx = lo + blocks[-1].b + blocks[-1].size - 1
    matched_word_count = sum(b.size for b in blocks)
    ratio = matched_word_count / len(script_norm)
    return first_idx, last_idx, ratio


def gap_before(words, idx):
    """Silence available immediately before words[idx]."""
    if idx <= 0:
        return float("inf")
    return max(0.0, words[idx]["start"] - words[idx - 1]["end"])


def gap_after(words, idx):
    """Silence available immediately after words[idx]."""
    if idx >= len(words) - 1:
        return float("inf")
    return max(0.0, words[idx + 1]["start"] - words[idx]["end"])


def walk_to_breath(words, idx, side, max_shift=MAX_SHIFT_WORDS):
    """Move a beat boundary to the nearest word index that has real silence on `side`.

    Returns (new_idx, shift, gap). shift 0 means the original boundary was already
    viable. A negative/positive shift means we included or dropped words to reach a
    breath.

    Direction preference is deliberate: for an IN boundary we prefer moving EARLIER
    (start a hair sooner, include a leading breath) and for an OUT boundary we prefer
    moving LATER (let the phrase finish). Cutting a word short is always worse than
    carrying a few extra frames of the speaker landing the line.
    """
    probe = gap_before if side == "in" else gap_after
    if probe(words, idx) >= MIN_VIABLE_GAP_S:
        return idx, 0, probe(words, idx)

    outward = -1 if side == "in" else 1   # preferred direction
    best = None
    for dist in range(1, max_shift + 1):
        for direction in (outward, -outward):
            j = idx + direction * dist
            if not (0 <= j < len(words)):
                continue
            g = probe(words, j)
            if g >= MIN_VIABLE_GAP_S:
                cand = (j, j - idx, g)
                # first hit in the preferred direction wins outright
                if direction == outward:
                    return cand
                if best is None:
                    best = cand
        if best is not None:
            return best
    return idx, 0, probe(words, idx)


def snap_bounds(first_start, last_end, prev_end, next_start, fps, duration_s):
    """Returns (in_frame, out_frame, in_pad_s, out_pad_s, in_tight, out_tight).

    Takes the four boundary timestamps directly rather than indexing a word
    list, so the caller can pass either the global transcript's numbers or
    ground-truthed isolated-window numbers without this function caring which.

    GUARD is frame-aware: at least 1.5 frames, so ceil()/floor() rounding at
    the end can never eat the whole guard and land back on the neighbor.
    """
    guard_s = max(0.040, 1.5 / fps)

    avail_in = max(0.0, first_start - prev_end)
    pad_in = min(TARGET_PAD_IN_S, max(0.0, avail_in - guard_s))
    in_tight = pad_in < MIN_PAD_S
    if in_tight:
        pad_in = max(0.0, min(pad_in, avail_in))
    in_s = max(0.0, first_start - pad_in)
    in_frame = max(0, math.floor(in_s * fps))

    avail_out = max(0.0, next_start - last_end)
    pad_out = min(TARGET_PAD_OUT_S, max(0.0, avail_out - guard_s))
    out_tight = pad_out < MIN_PAD_S
    if out_tight:
        pad_out = max(0.0, min(pad_out, avail_out))
    out_s = min(duration_s, last_end + pad_out)
    out_frame = math.ceil(out_s * fps)

    return in_frame, out_frame, round(pad_in, 3), round(pad_out, 3), in_tight, out_tight


def detect_condition_flag():
    """mlx_whisper's CLI flag name for disabling conditioning on previous
    text (needed so an isolated slice doesn't hallucinate continuity with
    audio it can't hear). Returns None if mlx_whisper isn't reachable at all;
    callers must treat that as "skip ground-truthing", not fatal."""
    try:
        help_out = subprocess.run(
            [*whisper_backend.cli(), "--help"],
            capture_output=True, text=True, check=True,
        ).stdout
    except (FileNotFoundError, subprocess.CalledProcessError):
        return None
    for cand in ("--condition-on-previous-text", "--condition_on_previous_text"):
        if cand in help_out:
            return cand
    return None


def isolate_transcribe(audio_path, win_start, win_end, model, condition_flag, tmp_dir, tag):
    """Re-transcribes [win_start, win_end] of audio_path alone. Returns a list
    of words with ABSOLUTE timestamps (win_start already added back in) plus
    the slice-relative ones needed for the edge-untrust check, or None on any
    failure -- ground-truthing is a best-effort upgrade, never a hard
    dependency of locate_beats.py."""
    win_start = max(0.0, win_start)
    if win_end <= win_start:
        return None
    slice_wav = tmp_dir / f"boundary_{tag}.wav"
    extract_cmd = ["ffmpeg", "-y", "-i", str(audio_path), "-ss", str(win_start), "-to", str(win_end),
                   "-ar", "16000", "-ac", "1", str(slice_wav)]
    try:
        subprocess.run(extract_cmd, capture_output=True, text=True, check=True)
    except (FileNotFoundError, subprocess.CalledProcessError):
        return None

    cmd = [*whisper_backend.cli(), str(slice_wav),
           "--model", model, "--word-timestamps", "True",
           "--output-format", "json", "--output-dir", str(tmp_dir)]
    if condition_flag:
        cmd += [condition_flag, "False"]
    try:
        subprocess.run(cmd, capture_output=True, text=True, check=True)
    except (FileNotFoundError, subprocess.CalledProcessError):
        return None
    produced = tmp_dir / f"{slice_wav.stem}.json"
    if not produced.exists():
        return None
    try:
        data = json.loads(produced.read_text())
    except json.JSONDecodeError:
        return None

    slice_dur = win_end - win_start
    out = []
    for seg in data.get("segments", []):
        for w in seg.get("words", []):
            out.append({
                "word": w["word"], "start": w["start"] + win_start, "end": w["end"] + win_start,
                "edge": w["start"] < BOUNDARY_EDGE_S or (slice_dur - w["end"]) < BOUNDARY_EDGE_S,
            })
    return out


def refine_timestamp(isolated, target_word, target_time, want_end):
    """Best isolated-slice match for `target_word` near `target_time`. Skips
    untrusted-edge words and anything that disagrees with the global pass by
    more than BOUNDARY_AGREE_S -- an isolated re-transcription drifts at its
    own edges too, so it only overrides the global number when it clearly
    agrees, never just because it ran."""
    if not isolated:
        return None
    target_norm = normalize(target_word)
    best, best_delta = None, None
    for w in isolated:
        if w["edge"] or normalize(w["word"]) != target_norm:
            continue
        t = w["end"] if want_end else w["start"]
        delta = abs(t - target_time)
        if delta > BOUNDARY_AGREE_S:
            continue
        if best_delta is None or delta < best_delta:
            best, best_delta = t, delta
    return best


def ground_truth_boundary(audio_path, model, condition_flag, tmp_dir, tag,
                           prev_w, first_w, last_w, next_w, duration_s):
    """Returns (first_start, last_end, prev_end, next_start), each individually
    ground-truthed against an isolated re-transcription when one is available
    and agrees, falling back to the global transcript's own number otherwise."""
    win_start = (prev_w["start"] if prev_w else first_w["start"]) - BOUNDARY_WINDOW_PAD_S
    win_end = (next_w["end"] if next_w else last_w["end"]) + BOUNDARY_WINDOW_PAD_S
    win_end = min(win_end, duration_s)
    isolated = isolate_transcribe(audio_path, win_start, win_end, model, condition_flag, tmp_dir, tag)

    first_start = refine_timestamp(isolated, first_w["word"], first_w["start"], want_end=False) or first_w["start"]
    last_end = refine_timestamp(isolated, last_w["word"], last_w["end"], want_end=True) or last_w["end"]
    prev_end = (refine_timestamp(isolated, prev_w["word"], prev_w["end"], want_end=True) or prev_w["end"]) if prev_w else 0.0
    next_start = (refine_timestamp(isolated, next_w["word"], next_w["start"], want_end=False) or next_w["start"]) if next_w else duration_s
    return first_start, last_end, prev_end, next_start


def text_in_range(words, first_idx, last_idx, in_frame, out_frame, fps):
    """The words that actually land fully inside the final, rounded range --
    the only honest source for the beat's display `text` (see module docstring,
    rule 3 and the paragraph above it).

    The matched span (first_idx..last_idx) is included unconditionally: padding
    only ever extends the range OUTWARD from that span's own start/end (see
    snap_bounds), so those words are contained by construction -- checking them
    again against the GLOBAL word list here would be wrong whenever ground
    truthing (--audio) moved the boundary using a different, more accurate
    timestamp for the same word than the global transcript has. Only the
    outward scan (for a bonus neighbor generous padding happened to reach)
    needs a live time check, and it uses the global list on purpose -- a bonus
    inclusion is a nice-to-have, not the guarantee this function exists for."""
    range_start = in_frame / fps - TEXT_EPSILON_S
    range_end = out_frame / fps + TEXT_EPSILON_S
    lo, hi = first_idx, last_idx
    while lo - 1 >= 0 and words[lo - 1]["start"] >= range_start:
        lo -= 1
    while hi + 1 < len(words) and words[hi + 1]["end"] <= range_end:
        hi += 1
    return " ".join(w["word"].strip() for w in words[lo:hi + 1])


def stumble_flags_in_span(stretch_flags, span_start, span_end):
    hits = []
    for f in stretch_flags:
        if f["start"] < span_end and f["end"] > span_start:
            hits.append({"word": f["word"].strip(), "start": f["start"], "end": f["end"], "dur": f["dur"]})
    return hits


def main():
    parser = argparse.ArgumentParser(description="Locate script.md beats in a transcript and propose snapped cut points.")
    parser.add_argument("script_md", help="path to script.md")
    parser.add_argument("--transcript", required=True, help="word-level transcript.json (pass the repaired one if it exists)")
    parser.add_argument("--flags", default=None, help="transcript.flags.json, for the >1.2s stumble audit")
    parser.add_argument("--fps", type=float, required=True)
    parser.add_argument("--duration", type=float, default=None, help="source duration_s (from probe.json); defaults to last word's end + 1s")
    parser.add_argument("--audio", default=None,
                         help="source audio.wav (from transcribe.py's out-dir). When given, every candidate's "
                              "boundary is ground-truthed against an isolated re-transcription -- see module "
                              "docstring. Omit to fall back to global-transcript timestamps only (faster, less exact).")
    parser.add_argument("--model", default=DEFAULT_MODEL, help="whisper model for isolated boundary re-transcription")
    parser.add_argument("--tmp-dir", default=None, help="scratch dir for isolated slices (default: alongside --out)")
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    beats = parse_script_md(args.script_md)
    words = load_words(args.transcript)
    stretch_flags = load_stretch_flags(args.flags)
    norm_words = [normalize(w["word"]) for w in words]
    duration_s = args.duration if args.duration is not None else words[-1]["end"] + 1.0

    condition_flag = None
    tmp_dir = None
    if args.audio:
        if not Path(args.audio).exists():
            sys.exit(f"error: --audio {args.audio} not found")
        condition_flag = detect_condition_flag()
        if condition_flag is None:
            print("warning: mlx_whisper not reachable, skipping isolated boundary ground-truthing "
                  "(falling back to the global transcript's timestamps for all boundaries)", file=sys.stderr)
        tmp_dir = Path(args.tmp_dir) if args.tmp_dir else Path(args.out).parent / "boundary_refine_tmp"
        tmp_dir.mkdir(parents=True, exist_ok=True)

    out_beats = []
    for beat in beats:
        script_norm = [normalize(w) for w in beat["text"].split() if normalize(w)]
        windows = find_candidate_windows(script_norm, norm_words)

        # Different window sizes can refine down to the identical (first_idx,
        # last_idx) span. Dedupe on that pair before building candidates, or
        # the same take shows up two or three times.
        refined_by_span = {}
        for score, win_start, win_end in windows:
            refined = refine_span(script_norm, words, norm_words, win_start, win_end)
            if refined is None:
                continue
            first_idx, last_idx, ratio = refined
            key = (first_idx, last_idx)
            if key not in refined_by_span or ratio > refined_by_span[key]:
                refined_by_span[key] = ratio

        candidates = []
        for (first_idx, last_idx), ratio in refined_by_span.items():
            # Relocate each boundary to the nearest point that has real silence.
            # Without this, snap_bounds correctly reports in_tight/out_tight and
            # then cuts anyway, which on talking-head footage means cutting through
            # speech at ~77% of boundaries.
            new_first, shift_in, gap_in = walk_to_breath(words, first_idx, "in")
            new_last, shift_out, gap_out = walk_to_breath(words, last_idx, "out")
            if new_first <= new_last:
                first_idx, last_idx = new_first, new_last
            else:
                shift_in = shift_out = 0  # relocation would invert the span; keep original

            first_w, last_w = words[first_idx], words[last_idx]
            prev_w = words[first_idx - 1] if first_idx > 0 else None
            next_w = words[last_idx + 1] if last_idx + 1 < len(words) else None

            if args.audio and condition_flag is not None:
                first_start, last_end, prev_end, next_start = ground_truth_boundary(
                    args.audio, args.model, condition_flag, tmp_dir, f"{beat['id']}_{first_idx}_{last_idx}",
                    prev_w, first_w, last_w, next_w, duration_s)
            else:
                first_start, last_end = first_w["start"], last_w["end"]
                prev_end = prev_w["end"] if prev_w else 0.0
                next_start = next_w["start"] if next_w else duration_s

            in_frame, out_frame, pad_in, pad_out, in_tight, out_tight = snap_bounds(
                first_start, last_end, prev_end, next_start, args.fps, duration_s)
            span_words = words[first_idx:last_idx + 1]
            flags = stumble_flags_in_span(stretch_flags, first_w["start"], last_w["end"])
            candidates.append({
                "in_frame": in_frame, "out_frame": out_frame,
                "in_s": round(in_frame / args.fps, 3), "out_s": round(out_frame / args.fps, 3),
                "pad_in_s": pad_in, "pad_out_s": pad_out,
                "in_tight": in_tight, "out_tight": out_tight,
                "shift_in_words": shift_in, "shift_out_words": shift_out,
                "gap_in_s": round(gap_in, 3) if gap_in != float("inf") else None,
                "gap_out_s": round(gap_out, 3) if gap_out != float("inf") else None,
                "match_ratio": round(ratio, 3),
                "text": text_in_range(words, first_idx, last_idx, in_frame, out_frame, args.fps),
                "raw_match_text": " ".join(w["word"].strip() for w in span_words),
                "stumble_flags": flags,
                "recommended": False,
            })

        # Rank: content correctness first (match_ratio), then audible
        # cleanliness (no stumble), then padding safety (not tight on either
        # side), then latest take as the final tiebreak.
        candidates.sort(key=lambda c: (
            -c["match_ratio"], len(c["stumble_flags"]),
            int(c["in_tight"]) + int(c["out_tight"]), -c["in_s"],
        ))
        if candidates:
            candidates[0]["recommended"] = True
        candidates.sort(key=lambda c: c["in_s"])

        out_beats.append({
            "id": beat["id"],
            "script_text": beat["text"],
            "headline": beat.get("headline"),
            "candidates": candidates,
        })

    report = {"script_md": str(args.script_md), "transcript": str(args.transcript), "fps": args.fps, "beats": out_beats}
    Path(args.out).write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")

    def tags(c):
        parts = []
        if c["stumble_flags"]:
            parts.append(f"STUMBLE:{[f['word'] for f in c['stumble_flags']]}")
        if c["in_tight"]:
            parts.append(f"IN_TIGHT(pad={c['pad_in_s']}s)")
        if c["out_tight"]:
            parts.append(f"OUT_TIGHT(pad={c['pad_out_s']}s)")
        return (" " + " ".join(parts)) if parts else ""

    print(f"{'BEAT':<14} {'#cand':>5}  best")
    for b in out_beats:
        if not b["candidates"]:
            print(f"{b['id']:<14} {'0':>5}  NO MATCH -- '{b['script_text'][:60]}'")
            continue
        rec = next(c for c in b["candidates"] if c["recommended"])
        print(f"{b['id']:<14} {len(b['candidates']):>5}  {rec['in_s']:.2f}-{rec['out_s']:.2f}s ratio={rec['match_ratio']}{tags(rec)}  \"{rec['text']}\"")
        for c in b["candidates"]:
            if not c["recommended"]:
                print(f"{'':<14} {'':>5}    alt {c['in_s']:.2f}-{c['out_s']:.2f}s ratio={c['match_ratio']}{tags(c)}  \"{c['text']}\"")
    tight_beats = [b["id"] for b in out_beats if b["candidates"] and
                   (next(c for c in b["candidates"] if c["recommended"])["in_tight"] or
                    next(c for c in b["candidates"] if c["recommended"])["out_tight"])]
    if tight_beats:
        print(f"\nTIGHT BOUNDARY on: {', '.join(tight_beats)} -- recommended pick could not get the minimum pad on"
              " one side. Read the alt takes; a clean alternate may exist. If not, say so to the user explicitly"
              " rather than shipping a silently compromised cut point.")
    print(f"\nwrote {args.out}")


if __name__ == "__main__":
    main()
