#!/usr/bin/env python3
"""Removed-span audit: catch cut spans that actually contained speech.

Born from a recording that needed four renders because
`tighten_ranges`/`silence_tighten` removed spans that had real words in them,
caught only by a human listening to every gap by hand. This automates that
manual check and writes it into `qa.md` so a bad cut can't ship silently.

For every removed span (the gap between two consecutive `timemap.json`
entries, in source seconds of `synced.mp4`):

  1. Extract the span's audio from `audio.wav`.
  2. Energy check: the loudest 100ms RMS window in dBFS. Flagged if it's
     louder than the recording's own silence threshold + 12dB -- a real
     silence shouldn't have a window that hot.
  3. Whisper check: transcribe the span in isolation with the same
     mlx-whisper settings the pipeline already uses. Flagged unless the
     result is empty or pure filler ("um", "you", "thank you", ...).

A span is flagged if either check fires, unless it matches an entry in
`plan.json`'s `_meta.content_cuts` (a removal approved by hand),
in which case it's reported as "approved cut" instead of "FLAGGED".

Importable (`run_audit(workdir)`) so `autocut.py --render` runs it as part of
its own QA stage, and standalone (`--qa-only` / running this file directly)
so it can be re-run against an existing workdir without re-rendering.
"""
import argparse
import json
import math
import re
import struct
import subprocess
import sys
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
import whisper_backend  # noqa: E402

HERE = Path(__file__).resolve().parent
OBS_EDIT = HERE.parent / "obs-edit"
CUT_VIDEO_PY = OBS_EDIT / "cut_video.py"

WHISPER_MODEL = "mlx-community/whisper-large-v3-turbo"
MIN_SPAN_S = 0.3
ENERGY_MARGIN_DB = 12
OVERLAP_EPS = 0.05
WINDOW_MS = 100

# Filler tokens a span can be made of and still count as clean. "so" and
# "yeah" only count when they are the ENTIRE span, not part of a longer line.
BASE_FILLERS = {"you", "um", "uh", "hmm", "mm", "mhm", "ah", "oh"}
SOLO_FILLERS = {"so", "yeah"}


def fmt_ts(s):
    sign = "-" if s < 0 else ""
    s = abs(s)
    m, sec = divmod(s, 60)
    return f"{sign}{int(m):02d}:{sec:05.2f}"


def load_cut_video():
    import importlib.util
    spec = importlib.util.spec_from_file_location("obs_edit_cut_video", CUT_VIDEO_PY)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def find_removed_spans(timemap):
    """(idx, srcStart-of-gap, srcEnd-of-gap) for every gap between two
    consecutive timemap entries, 1-indexed in original order. Includes gaps
    under MIN_SPAN_S -- those are still listed, just not audio-checked."""
    entries = timemap["entries"]
    spans = []
    for i in range(len(entries) - 1):
        gap_start = entries[i]["srcEnd"]
        gap_end = entries[i + 1]["srcStart"]
        if gap_end > gap_start:
            spans.append((i + 1, gap_start, gap_end))
    return spans


def overlaps_content_cut(start, end, content_cuts):
    for c in content_cuts:
        if min(end, c["to"]) - max(start, c["from"]) > -OVERLAP_EPS:
            return True
    return False


def extract_span_wav(audio_wav, start, end, out_path):
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-i", str(audio_wav),
        "-ss", f"{start:.3f}", "-to", f"{end:.3f}",
        "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", str(out_path),
    ], check=True)


def loudest_window_dbfs(wav_path, window_ms=WINDOW_MS):
    """Loudest window_ms RMS window in the clip, in dBFS. Pure Python over the
    s16le samples (prefix sum of squares, so each window is O(1)); no numpy."""
    with wave.open(str(wav_path), "rb") as w:
        assert w.getsampwidth() == 2, "expected s16le"
        n = w.getnframes()
        sr = w.getframerate()
        raw = w.readframes(n)
    count = len(raw) // 2
    if count == 0:
        return -99.0
    samples = struct.unpack(f"<{count}h", raw[:count * 2])

    window = max(1, int(sr * window_ms / 1000))
    window = min(window, count)

    prefix = [0] * (count + 1)
    for i, s in enumerate(samples):
        prefix[i + 1] = prefix[i] + s * s

    best_sumsq = 0
    hop = max(1, window // 4)
    for start in range(0, count - window + 1, hop):
        sumsq = prefix[start + window] - prefix[start]
        if sumsq > best_sumsq:
            best_sumsq = sumsq

    if best_sumsq <= 0:
        return -99.0
    rms = math.sqrt(best_sumsq / window)
    return 20 * math.log10(rms / 32768.0)


def normalize_text(text):
    t = text.strip().lower()
    t = re.sub(r"[^\w\s]", "", t)
    t = re.sub(r"\s+", " ", t).strip()
    return t


def is_clean_transcript(normalized):
    if not normalized:
        return True
    if normalized == "thank you":
        return True
    if normalized in SOLO_FILLERS:
        return True
    tokens = normalized.split()
    return bool(tokens) and all(t in BASE_FILLERS for t in tokens)


# One process loads the model once and loops over every span. One `uvx mlx_whisper` per
# span reloaded the model each time (10 spans: 16.5 s vs 5.1 s, identical text). Same
# settings as the CLI: temperature 0, no cross-segment conditioning, txt = one stripped
# line per segment.
TRANSCRIBE_WORKER = """
import json, sys
import mlx_whisper
paths, model, language, out = sys.argv[1:5]
texts = {}
for p in json.loads(paths):
    r = mlx_whisper.transcribe(p, path_or_hf_repo=model, temperature=0,
                               condition_on_previous_text=False,
                               language=language or None)
    texts[p] = "\\n".join(seg["text"].strip() for seg in r["segments"])
json.dump(texts, open(out, "w"))
"""


def transcribe_spans(wav_paths, language, out_dir):
    """{wav path: text} for all spans, one Whisper process."""
    if not wav_paths:
        return {}
    out_json = out_dir / "span_transcripts.json"
    if whisper_backend.is_mlx():
        cmd = ["uv", "run", "--no-project", "--with", "mlx-whisper==0.4.3", "python", "-c",
               TRANSCRIBE_WORKER, json.dumps([str(p) for p in wav_paths]),
               WHISPER_MODEL, language or "", str(out_json)]
    else:
        cmd = whisper_backend.texts(wav_paths, language, out_json)
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0 or not out_json.exists():
        sys.exit(f"error: Whisper span transcription failed:\n{(r.stderr or '')[-2000:]}")
    texts = json.loads(out_json.read_text())
    return {Path(p): t.strip() for p, t in texts.items()}


def span_wav_path(idx, removed_dir):
    return removed_dir / f"span{idx:02d}.wav"


def audit_span(idx, start, end, audio_wav, texts, threshold_db, content_cuts, removed_dir):
    dur = end - start
    approved = overlaps_content_cut(start, end, content_cuts)

    if dur < MIN_SPAN_S:
        return {
            "idx": idx, "start": start, "end": end, "dur": dur,
            "loudest_db": None, "text": "", "approved": approved,
            "verdict": "clean", "note": f"< {MIN_SPAN_S}s, not analyzed",
        }

    span_wav = span_wav_path(idx, removed_dir)
    loudest_db = loudest_window_dbfs(span_wav)
    energy_flag = loudest_db > (threshold_db + ENERGY_MARGIN_DB)

    text = texts[span_wav]
    whisper_flag = not is_clean_transcript(normalize_text(text))

    would_flag = energy_flag or whisper_flag
    if not would_flag:
        verdict = "clean"
    elif approved:
        verdict = "approved cut"
    else:
        verdict = "FLAGGED"

    return {
        "idx": idx, "start": start, "end": end, "dur": dur,
        "loudest_db": loudest_db, "text": text, "approved": approved,
        "verdict": verdict, "note": "",
    }


PT_VOICED_DB = -45.0     # --lang pt: voiced = above this on 5 ms frames (the speech floor snap_edges uses)
PT_MIN_VOICED_S = 0.06  # --lang pt: unapproved voiced audio shorter than this is a click or a breath
PT_APPROVED_DILATE = 0.10  # an approved removal covers this much sound beyond its edges (the snapper moves edges)


def unapproved_voiced(start, end, db, hop, content_cuts, words):
    """--lang pt: voiced stretches of [start, end] (5 ms frames of audio.wav above PT_VOICED_DB) that no approved
    removal covers, as [(from, to, "the words")]. Approved = content_cuts whose reason is not "snap"; a "snap" entry
    only pins an edge for the cutter and approves nothing. Only stretches that hold a verbatim word count."""
    import numpy as np
    approved = [(c["from"] - PT_APPROVED_DILATE, c["to"] + PT_APPROVED_DILATE)
                for c in content_cuts if c.get("reason") != "snap"]
    i0, i1 = int(start / hop), min(int(end / hop) + 1, len(db))
    voiced = db[i0:i1] > PT_VOICED_DB
    runs, i = [], 0
    while i < len(voiced):
        if voiced[i]:
            j = i
            while j < len(voiced) and (voiced[j] or (j + 8 < len(voiced) and voiced[j:j + 8].any())):
                j += 1
            runs.append(((i0 + i) * hop, (i0 + j) * hop))
            i = j
        else:
            i += 1
    out = []
    for a, b in runs:
        a, b = max(a, start), min(b, end)
        pieces = [(a, b)]
        for ca, cb in approved:
            nxt = []
            for x, y in pieces:
                if cb <= x or ca >= y:
                    nxt.append((x, y))
                    continue
                if ca > x:
                    nxt.append((x, ca))
                if cb < y:
                    nxt.append((cb, y))
            pieces = nxt
        for x, y in pieces:
            if y - x < PT_MIN_VOICED_S:
                continue
            ws = [w["word"].strip() for w in words
                  if min(y, w["end"]) - max(x, w["start"]) >= min(0.04, 0.5 * (w["end"] - w["start"]))]
            if ws:
                out.append((round(x, 3), round(y, 3), " ".join(ws)))
    return out


# Whisper writes these over near-silence on Portuguese takes (language=pt does not stop it); a span this quiet that
# says only one of them is clean. Louder spans are judged as they are.
PT_HALLUCINATIONS = {"e aí", "obrigado", "obrigada", "tchau", "tchau tchau", "legendas pela comunidade amaraorg",
                     "legendas pela comunidade amara org", "amara org", "e aí pessoal"}
PT_SILENCE_MARGIN_DB = 6


def is_silent_span(wav_path, threshold_db):
    """--lang pt: no Whisper pass on a span whose loudest 100 ms window is within 6 dB of the silence threshold."""
    return loudest_window_dbfs(wav_path) < threshold_db + PT_SILENCE_MARGIN_DB


def audit_span_pt(idx, start, end, audio_wav, texts, threshold_db, content_cuts, removed_dir, db, hop, words):
    span_wav = span_wav_path(idx, removed_dir)
    if end - start >= MIN_SPAN_S and span_wav not in texts:
        return {"idx": idx, "start": start, "end": end, "dur": end - start, "loudest_db": loudest_window_dbfs(span_wav),
                "text": "", "approved": False, "verdict": "silence", "note": "silence, Whisper not run"}
    row = audit_span(idx, start, end, audio_wav, texts, threshold_db, content_cuts, removed_dir)
    if row["loudest_db"] is None:
        return row
    if normalize_text(row["text"]) in PT_HALLUCINATIONS and row["loudest_db"] <= threshold_db + ENERGY_MARGIN_DB:
        row["verdict"], row["note"] = "clean", f"quiet span, Whisper wrote {row['text']!r}"
        row["text"] = ""
    bad = unapproved_voiced(start, end, db, hop, content_cuts, words)
    would_flag = row["verdict"] != "clean"
    if bad:
        row["verdict"] = "FLAGGED"
        row["text"] = f"{row['text']} || unapproved speech: " + "; ".join(f"[{a:.2f}-{b:.2f}] {t}" for a, b, t in bad)
    else:
        row["verdict"] = "approved cut" if would_flag else "clean"
    return row


def render_section(rows):
    lines = ["## Removed-span audit", ""]
    lines.append(
        "Every gap `tighten`/`silence_tighten` removed, checked in isolation for "
        "leftover speech. Read this table before showing `qa.md` to the user -- a "
        "FLAGGED row means the cut is not shippable.")
    lines.append("")
    lines.append("| span | source range | duration | loudest 100ms window | whisper text | verdict |")
    lines.append("|---|---|---|---|---|---|")
    for r in rows:
        rng = f"{fmt_ts(r['start'])}-{fmt_ts(r['end'])}"
        db = f"{r['loudest_db']:.1f} dB" if r["loudest_db"] is not None else "n/a"
        text = repr(r["text"]) if r["text"] else (f"({r['note']})" if r["note"] else "(empty)")
        lines.append(f"| span{r['idx']:02d} | {rng} | {r['dur']:.2f}s | {db} | {text} | {r['verdict']} |")
    lines.append("")
    return "\n".join(lines) + "\n"


def update_qa_md(qa_md_path, section_text):
    path = Path(qa_md_path)
    if path.exists():
        content = path.read_text()
    else:
        content = "# QA (audit only, no render section)\n"
    marker = "## Removed-span audit"
    idx = content.find(marker)
    content = (content[:idx] if idx != -1 else content).rstrip() + "\n\n"
    content += section_text
    path.write_text(content)


def run_audit(workdir, lang="en"):
    pt = lang[:2] == "pt"
    workdir = Path(workdir)
    timemap = json.loads((workdir / "timemap.json").read_text())
    plan = json.loads((workdir / "plan.json").read_text())
    audio_wav = workdir / "audio.wav"
    synced = Path(plan["source"])
    raw_transcript_path = workdir / "transcript.raw.json"
    language = None
    if raw_transcript_path.exists():
        language = json.loads(raw_transcript_path.read_text()).get("language")
    content_cuts = plan.get("_meta", {}).get("content_cuts", [])

    cut_video_mod = load_cut_video()
    threshold_db = cut_video_mod.silence_threshold_db(synced)

    removed_dir = workdir / "qa" / "removed"
    removed_dir.mkdir(parents=True, exist_ok=True)

    spans = find_removed_spans(timemap)
    long_spans = [(idx, start, end) for idx, start, end in spans if end - start >= MIN_SPAN_S]
    for idx, start, end in long_spans:
        extract_span_wav(audio_wav, start, end, span_wav_path(idx, removed_dir))
    to_transcribe = [span_wav_path(idx, removed_dir) for idx, _, _ in long_spans]
    if pt:
        to_transcribe = [p_ for p_ in to_transcribe if not is_silent_span(p_, threshold_db)]
    texts = transcribe_spans(to_transcribe, language, removed_dir)
    if pt:
        import numpy as np
        w = wave.open(str(audio_wav))
        x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float) / 32768
        hop = int(round(w.getframerate() * 0.005))
        n = len(x) // hop
        db = 20 * np.log10(np.sqrt((x[: n * hop].reshape(n, hop) ** 2).mean(1)) + 1e-9)
        vb = json.loads((workdir / "verbatim.json").read_text())
        words = [u for u in (vb["words"] if isinstance(vb, dict) else vb) if not u["word"].strip().startswith("[")]
        rows = [audit_span_pt(idx, start, end, audio_wav, texts, threshold_db, content_cuts, removed_dir, db, 0.005, words)
                for idx, start, end in spans]
    else:
        rows = [
            audit_span(idx, start, end, audio_wav, texts, threshold_db, content_cuts, removed_dir)
            for idx, start, end in spans
        ]

    section = render_section(rows)
    update_qa_md(workdir / "qa.md", section)

    flagged = [r for r in rows if r["verdict"] == "FLAGGED"]
    print(f"removed-span audit: {len(rows)} spans, {len(flagged)} flagged")
    print(f"  (energy flag line: {threshold_db + ENERGY_MARGIN_DB:.1f}dB = "
          f"silence threshold {threshold_db:.1f}dB + {ENERGY_MARGIN_DB}dB)")
    for r in flagged:
        print(f"  span{r['idx']:02d} [{fmt_ts(r['start'])}-{fmt_ts(r['end'])}] "
              f"{r['loudest_db']:.1f}dB: {r['text']!r}")

    return rows


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("workdir")
    args = ap.parse_args()
    run_audit(Path(args.workdir).resolve())


if __name__ == "__main__":
    main()
