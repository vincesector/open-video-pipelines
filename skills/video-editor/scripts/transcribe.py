#!/usr/bin/env python3
"""Transcribe a video/audio file with word-level timestamps and audit the result.

This script only DETECTS suspect words -- it never fixes them. Per
references/transcription.md, the agent must re-transcribe flagged slices with
--condition_on_previous_text False and re-anchor them into the transcript.

Usage: python3 transcribe.py <video-or-audio> --out-dir <dir> [--model mlx-community/whisper-large-v3-turbo]
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts" / "lib"))
import whisper_backend  # noqa: E402

AUDIO_EXTS = {".wav", ".mp3", ".m4a", ".flac", ".aac", ".ogg"}
STRETCH_THRESHOLD = 1.2
GAP_THRESHOLD = 1.5
DEDUPE_GAP = 0.45


def extract_audio(input_path, out_dir):
    wav_path = out_dir / "audio.wav"
    cmd = ["ffmpeg", "-i", str(input_path), "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", str(wav_path), "-y"]
    try:
        subprocess.run(cmd, capture_output=True, text=True, check=True)
    except FileNotFoundError:
        sys.exit("error: ffmpeg not found on PATH")
    except subprocess.CalledProcessError as e:
        sys.exit(f"error: audio extraction failed: {e.stderr.strip()[-300:]}")
    return wav_path


def run_mlx_whisper(wav_path, out_dir, model):
    cmd = [*whisper_backend.cli(), str(wav_path),
           "--model", model, "--word-timestamps", "True",
           "--output-format", "json", "--output-dir", str(out_dir)]
    try:
        subprocess.run(cmd, capture_output=True, text=True, check=True)
    except FileNotFoundError:
        sys.exit("error: uvx not found on PATH")
    except subprocess.CalledProcessError as e:
        sys.exit(f"error: mlx_whisper failed: {e.stderr.strip()[-500:]}")
    produced = out_dir / f"{wav_path.stem}.json"
    if not produced.exists():
        sys.exit(f"error: expected mlx_whisper output {produced} not found")
    return produced


def flatten_words(transcript):
    words = []
    for seg in transcript.get("segments", []):
        for w in seg.get("words", []):
            words.append({"word": w["word"], "start": w["start"], "end": w["end"]})
    return words


def audit(words):
    flags = []
    cleaned = []
    for w in words:
        if cleaned:
            prev = cleaned[-1]
            same = w["word"].strip().lower() == prev["word"].strip().lower()
            gap = w["start"] - prev["end"]
            if same and gap < DEDUPE_GAP:
                flags.append({"type": "dedupe", "word": w["word"], "dropped_start": prev["start"], "kept_start": w["start"]})
                cleaned.pop()
        cleaned.append(w)

    for w in cleaned:
        dur = w["end"] - w["start"]
        if dur > STRETCH_THRESHOLD:
            flags.append({"type": "stretched", "word": w["word"], "start": w["start"], "end": w["end"], "dur": round(dur, 3)})

    for i in range(1, len(cleaned)):
        gap = cleaned[i]["start"] - cleaned[i - 1]["end"]
        if gap > GAP_THRESHOLD:
            flags.append({"type": "gap", "after_word": cleaned[i - 1]["word"], "gap_s": round(gap, 3), "t": round(cleaned[i - 1]["end"], 3)})

    return flags, cleaned


def write_markdown(transcript, out_path):
    lines = []
    for seg in transcript.get("segments", []):
        t = seg.get("start", 0)
        mm, ss = int(t // 60), int(t % 60)
        lines.append(f"[{mm}:{ss:02d}] {seg.get('text', '').strip()}")
    out_path.write_text("\n".join(lines) + "\n")


def main():
    parser = argparse.ArgumentParser(description="Transcribe with word timestamps via mlx-whisper and audit for stretch/gap/dupe issues.")
    parser.add_argument("input", help="path to input video or audio file")
    parser.add_argument("--out-dir", required=True, help="directory to write audio.wav, transcript.json, flags, and md")
    parser.add_argument("--model", default="mlx-community/whisper-large-v3-turbo", help="whisper model to use")
    args = parser.parse_args()

    input_path = Path(args.input)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    transcript_path = out_dir / "transcript.json"

    if transcript_path.exists():
        print("cached: using existing transcript.json")
    else:
        if input_path.suffix.lower() in AUDIO_EXTS:
            wav_path = input_path
        else:
            wav_path = extract_audio(input_path, out_dir)
        produced = run_mlx_whisper(wav_path, out_dir, args.model)
        produced.rename(transcript_path)

    try:
        transcript = json.loads(transcript_path.read_text())
    except (json.JSONDecodeError, OSError) as e:
        sys.exit(f"error: could not read transcript.json: {e}")

    words = flatten_words(transcript)
    flags, cleaned = audit(words)

    flags_path = out_dir / "transcript.flags.json"
    flags_path.write_text(json.dumps({"word_count": len(cleaned), "flags": flags}, indent=2))
    write_markdown(transcript, out_dir / "transcript.md")

    by_type = {}
    for f in flags:
        by_type[f["type"]] = by_type.get(f["type"], 0) + 1
    summary = ", ".join(f"{k}={v}" for k, v in sorted(by_type.items())) or "none"
    print(f"audit: {len(flags)} flags ({summary})")
    print(f"wrote {flags_path}")
    print(f"wrote {out_dir / 'transcript.md'}")


if __name__ == "__main__":
    main()
