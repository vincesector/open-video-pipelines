#!/usr/bin/env python3
"""Assemble cut.mp4 from edit.json's beats (SOURCE frame ranges), in beat order.

ALWAYS re-encodes. Never `-c copy`: stream copy snaps cut points to the nearest
keyframe and silently moves every boundary the user approved (non-negotiable
rule 4). One ffmpeg invocation, one filter_complex trim+concat, one encode --
not N per-beat re-encodes concatenated afterward, which would compound
generation loss and give discontinuous PTS at the joins.

Every beat's audio gets a 30ms fade in and out before the concat (steal from
browser-use/video-use). Even a boundary that lands in real silence can still
click on a hard digital edge; the fade removes that whole class of artifact
for the cost of two filter args per beat.

Usage:
    python3 assemble_cut.py <edit.json> <source.mp4> --out cut.mp4
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description="Assemble cut.mp4 from edit.json beats via a single re-encoded ffmpeg pass.")
    parser.add_argument("edit_json", help="path to edit.json")
    parser.add_argument("source", help="path to the raw source video")
    parser.add_argument("--out", required=True, help="path to write cut.mp4")
    parser.add_argument("--crf", type=int, default=17)
    parser.add_argument("--preset", default="veryfast")
    parser.add_argument("--fade", type=float, default=0.03, help="audio fade in/out per beat, seconds")
    args = parser.parse_args()

    edit = json.loads(Path(args.edit_json).read_text())
    beats = edit.get("beats", [])
    fps = edit.get("fps")
    if not beats:
        sys.exit("error: edit.json has no beats")
    if not fps:
        sys.exit("error: edit.json has no top-level fps")

    # `trim` (video) takes frame numbers directly. `atrim` (audio) has no
    # frame-based option -- audio has no fixed "frame" -- so the same beat
    # boundary goes in as seconds, converted via the source fps.
    parts = []
    for i, b in enumerate(beats):
        if b["out"] <= b["in"]:
            sys.exit(f"error: beat '{b['id']}' has out <= in ({b['in']}-{b['out']})")
        start_s, end_s = b["in"] / fps, b["out"] / fps
        dur_s = end_s - start_s
        fade = min(args.fade, dur_s / 2)  # never let in/out fades overlap on a very short beat
        parts.append(
            f"[0:v]trim=start_frame={b['in']}:end_frame={b['out']},setpts=PTS-STARTPTS[v{i}];"
            f"[0:a]atrim=start={start_s:.6f}:end={end_s:.6f},asetpts=PTS-STARTPTS,"
            f"afade=t=in:st=0:d={fade:.4f},afade=t=out:st={dur_s - fade:.4f}:d={fade:.4f}[a{i}];"
        )
    concat_inputs = "".join(f"[v{i}][a{i}]" for i in range(len(beats)))
    filter_complex = "".join(parts) + f"{concat_inputs}concat=n={len(beats)}:v=1:a=1[outv][outa]"

    cmd = [
        "ffmpeg", "-y", "-i", str(args.source),
        "-filter_complex", filter_complex,
        "-map", "[outv]", "-map", "[outa]",
        "-c:v", "libx264", "-crf", str(args.crf), "-preset", args.preset, "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k",
        str(args.out),
    ]
    print("beats (source frames): " + ", ".join(f"{b['id']}={b['in']}-{b['out']}" for b in beats))
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True)
    except FileNotFoundError:
        sys.exit("error: ffmpeg not found on PATH")
    if proc.returncode != 0:
        sys.exit(f"error: ffmpeg failed:\n{proc.stderr[-2000:]}")

    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
