#!/usr/bin/env python3
"""Repair stretched/gap flags from transcribe.py's audit by re-transcribing
isolated slices and splicing the corrected words back in.

Whisper hides pauses/stumbles by absorbing them into a neighboring word's
timestamp. Re-transcribing an isolated slice with conditioning on previous
text disabled reveals the true onsets, but isolated-slice timing drifts
+/-0.2-0.5s at the slice edges even when the run agrees on the word. So:
anchor corrections on interior words whose timing agrees with the original
transcript across both runs, and never trust the very edge of a slice (that
onset is clamped to the slice boundary, not a real onset).

<out-dir> must contain transcript.json + transcript.flags.json + audio.wav,
as written by transcribe.py. Writes transcript.repaired.json and
repair-report.json. Never touches transcript.json.
"""
import argparse
import difflib
import json
import string
import subprocess
import sys
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts" / "lib"))
import whisper_backend  # noqa: E402

EDGE_S = 0.25       # slice-relative zone near slice bounds: untrusted onsets
AGREE_S = 0.35      # max start-time disagreement between runs to accept an anchor
DEDUPE_GAP = 0.45   # same threshold transcribe.py's audit uses

def norm(word):
    return word.strip().strip(string.punctuation).lower()

def audio_duration(path):
    try:
        with wave.open(str(path), "rb") as wf:
            return wf.getnframes() / wf.getframerate()
    except (wave.Error, EOFError):
        out = subprocess.run(
            ["ffprobe", "-v", "quiet", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
            capture_output=True, text=True, check=True,
        )
        return float(out.stdout.strip())

def check_tools():
    try:
        subprocess.run(["ffmpeg", "-version"], capture_output=True, check=True)
    except FileNotFoundError:
        sys.exit("error: ffmpeg not found on PATH")
    try:
        help_out = subprocess.run(
            [*whisper_backend.cli(), "--help"],
            capture_output=True, text=True, check=True,
        ).stdout
    except FileNotFoundError:
        sys.exit("error: uvx not found on PATH (whisper unavailable)")
    except subprocess.CalledProcessError as e:
        sys.exit(f"error: mlx_whisper unavailable: {e.stderr.strip()[-300:]}")
    condition_flag = None
    for cand in ("--condition-on-previous-text", "--condition_on_previous_text"):
        if cand in help_out:
            condition_flag = cand
            break
    return condition_flag

def flags_to_windows(flags, pad, duration):
    spans = []
    for f in flags:
        if f["type"] == "stretched":
            spans.append((max(0.0, f["start"] - pad), min(duration, f["end"] + pad), [f]))
        elif f["type"] == "gap":
            s, e = f["t"], f["t"] + f["gap_s"]
            spans.append((max(0.0, s - pad), min(duration, e + pad), [f]))
    spans.sort(key=lambda s: s[0])
    merged = []
    for s, e, fl in spans:
        if merged and s <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], e), merged[-1][2] + fl)
        else:
            merged.append((s, e, fl))
    return merged

def flatten_words(transcript):
    words = []
    for seg in transcript.get("segments", []):
        for w in seg.get("words", []):
            words.append({"word": w["word"], "start": w["start"], "end": w["end"]})
    return words

def run_slice_whisper(slice_wav, tmp_dir, model, condition_flag):
    cmd = [*whisper_backend.cli(), str(slice_wav),
           "--model", model, "--word-timestamps", "True",
           "--output-format", "json", "--output-dir", str(tmp_dir)]
    if condition_flag:
        cmd += [condition_flag, "False"]
    subprocess.run(cmd, capture_output=True, text=True, check=True)
    produced = tmp_dir / f"{slice_wav.stem}.json"
    if not produced.exists():
        raise RuntimeError(f"expected {produced} not found")
    return flatten_words(json.loads(produced.read_text()))

def anchor_and_splice(orig_words, orig_lo, orig_hi, slice_words, win_start, slice_dur):
    """Match slice_words (converted to absolute time) against orig_words[orig_lo:orig_hi]
    by normalized text. Return (new_slice, words_changed) or None if no agreement."""
    abs_slice = [{"word": w["word"], "start": w["start"] + win_start, "end": w["end"] + win_start,
                  "_rel_start": w["start"], "_rel_end": w["end"]} for w in slice_words]

    orig_norm = [norm(orig_words[i]["word"]) for i in range(orig_lo, orig_hi)]
    slice_norm = [norm(w["word"]) for w in abs_slice]
    sm = difflib.SequenceMatcher(None, orig_norm, slice_norm, autojunk=False)

    anchors = []  # (orig_idx_absolute, slice_idx)
    for block in sm.get_matching_blocks():
        for k in range(block.size):
            oi = orig_lo + block.a + k
            si = block.b + k
            sw = abs_slice[si]
            if sw["_rel_start"] < EDGE_S or (slice_dur - sw["_rel_end"]) < EDGE_S:
                continue  # untrusted edge onset, never usable as an anchor
            if abs(orig_words[oi]["start"] - sw["start"]) > AGREE_S:
                continue  # runs disagree here, not a safe anchor
            anchors.append((oi, si))

    if len(anchors) < 2:
        return None
    anchors.sort()
    first_oi, first_si = anchors[0]
    last_oi, last_si = anchors[-1]
    if first_oi >= last_oi:
        return None

    new_words = [{"word": w["word"], "start": round(w["start"], 3), "end": round(w["end"], 3)}
                 for w in abs_slice[first_si:last_si + 1]]
    return {"anchor_lo": first_oi, "anchor_hi": last_oi, "new_words": new_words}

def dedupe(words):
    cleaned = []
    for w in words:
        if cleaned:
            prev = cleaned[-1]
            same = norm(w["word"]) == norm(prev["word"])
            if same and (w["start"] - prev["end"]) < DEDUPE_GAP:
                cleaned.pop()
        cleaned.append(w)
    return cleaned

def rebuild_segments(orig_segments, final_words):
    segs = [dict(s) for s in orig_segments]
    for s in segs:
        s["words"] = []
    if not segs:
        return segs
    idx = 0
    for w in final_words:
        while idx < len(segs) - 1 and w["start"] >= segs[idx]["end"]:
            idx += 1
        segs[idx]["words"].append(w)
    return segs

def mark(report, win, win_flags, action, reason=None, detail=None, words=0):
    entry = {"window": [round(win[0], 3), round(win[1], 3)], "flags": [f["type"] for f in win_flags],
             "action": action, "reason": reason, "words_changed": words}
    if detail:
        entry["detail"] = detail
    report.append(entry)

def main():
    parser = argparse.ArgumentParser(description="Re-transcribe flagged transcript windows and splice corrected words back in.")
    parser.add_argument("out_dir", help="directory containing transcript.json, transcript.flags.json, audio.wav")
    parser.add_argument("--audio", help="path to audio wav (default: <out-dir>/audio.wav)")
    parser.add_argument("--model", default="mlx-community/whisper-large-v3-turbo")
    parser.add_argument("--pad", type=float, default=2.0, help="seconds of padding around each flagged region")
    parser.add_argument("--force", action="store_true", help="overwrite existing transcript.repaired.json")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    transcript_path = out_dir / "transcript.json"
    flags_path = out_dir / "transcript.flags.json"
    audio_path = Path(args.audio) if args.audio else out_dir / "audio.wav"
    repaired_path = out_dir / "transcript.repaired.json"
    report_path = out_dir / "repair-report.json"

    if repaired_path.exists() and not args.force:
        print(f"cached: {repaired_path} exists, skipping (--force to redo)")
        return

    for p in (transcript_path, flags_path, audio_path):
        if not p.exists():
            sys.exit(f"error: missing required input {p}")

    condition_flag = check_tools()

    transcript = json.loads(transcript_path.read_text())
    flags = json.loads(flags_path.read_text()).get("flags", [])
    duration = audio_duration(audio_path)
    orig_words = flatten_words(transcript)

    windows = flags_to_windows(flags, args.pad, duration)

    tmp_dir = out_dir / "repair_tmp"
    tmp_dir.mkdir(exist_ok=True)

    ops = []
    report = []
    for n, (win_start, win_end, win_flags) in enumerate(windows):
        win = (win_start, win_end)
        slice_wav = tmp_dir / f"slice_{n:02d}.wav"
        cmd = ["ffmpeg", "-y", "-i", str(audio_path), "-ss", str(win_start), "-to", str(win_end),
               "-ar", "16000", "-ac", "1", str(slice_wav)]
        try:
            subprocess.run(cmd, capture_output=True, text=True, check=True)
        except subprocess.CalledProcessError as e:
            mark(report, win, win_flags, "skipped", "slice-extract-failed", e.stderr.strip()[-200:])
            continue

        try:
            slice_words = run_slice_whisper(slice_wav, tmp_dir, args.model, condition_flag)
        except (subprocess.CalledProcessError, RuntimeError) as e:
            mark(report, win, win_flags, "skipped", "slice-transcribe-failed", str(e)[-200:])
            continue

        win_lo = next((i for i, w in enumerate(orig_words) if w["end"] > win_start), len(orig_words))
        win_hi = next((i for i, w in enumerate(orig_words) if w["start"] >= win_end), len(orig_words))
        splice = anchor_and_splice(orig_words, win_lo, win_hi, slice_words, win_start, win_end - win_start) if win_lo < win_hi else None
        if splice is None:
            mark(report, win, win_flags, "skipped", "no-anchor-agreement")
            continue

        anchor_lo, anchor_hi = splice["anchor_lo"], splice["anchor_hi"]
        changed = anchor_hi - anchor_lo + 1 != len(splice["new_words"]) or any(
            orig_words[anchor_lo + k]["start"] != splice["new_words"][k]["start"]
            or orig_words[anchor_lo + k]["end"] != splice["new_words"][k]["end"]
            for k in range(min(anchor_hi - anchor_lo + 1, len(splice["new_words"])))
        )
        if not changed:
            mark(report, win, win_flags, "skipped", "no-change")
            continue

        ops.append(splice)
        mark(report, win, win_flags, "fixed", words=len(splice["new_words"]))

    ops.sort(key=lambda o: o["anchor_lo"])
    final_words = []
    i = 0
    for op in ops:
        final_words.extend(orig_words[i:op["anchor_lo"]])
        final_words.extend(op["new_words"])
        i = op["anchor_hi"] + 1
    final_words.extend(orig_words[i:])

    final_words = dedupe(final_words)

    repaired = {
        "text": transcript.get("text", ""),
        "language": transcript.get("language"),
        "segments": rebuild_segments(transcript.get("segments", []), final_words),
    }
    repaired_path.write_text(json.dumps(repaired, indent=2))
    report_path.write_text(json.dumps(report, indent=2))

    print(f"{'window':>18}  {'action':>8}  {'reason':>22}  words")
    for e in report:
        w = e["window"]
        print(f"{w[0]:>8.2f}-{w[1]:<8.2f}  {e['action']:>8}  {str(e.get('reason') or '-'):>22}  {e['words_changed']}")
    fixed = sum(1 for e in report if e["action"] == "fixed")
    print(f"\n{fixed}/{len(report)} windows fixed -> {repaired_path}")
    print(f"wrote {report_path}")

if __name__ == "__main__":
    main()
