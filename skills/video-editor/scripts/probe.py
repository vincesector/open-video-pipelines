#!/usr/bin/env python3
"""Probe a video file with ffprobe and write a normalized JSON summary.

Usage: python3 probe.py <video> --out <probe.json>

Writes: {path, duration_s, fps, width, height, rotation, has_audio,
audio_sample_rate, aspect, orientation}. Also prints the JSON to stdout.
"""
import argparse
import json
import subprocess
import sys
from fractions import Fraction


def run_ffprobe(video_path):
    cmd = [
        "ffprobe", "-v", "quiet", "-print_format", "json",
        "-show_format", "-show_streams", video_path,
    ]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, check=True)
    except FileNotFoundError:
        sys.exit("error: ffprobe not found on PATH")
    except subprocess.CalledProcessError as e:
        sys.exit(f"error: ffprobe failed: {e.stderr.strip()}")
    try:
        return json.loads(result.stdout)
    except json.JSONDecodeError:
        sys.exit("error: ffprobe returned invalid JSON")


def parse_fps(avg_frame_rate):
    try:
        frac = Fraction(avg_frame_rate)
        if frac.denominator == 0:
            return 0.0
        return round(float(frac), 3)
    except (ValueError, ZeroDivisionError):
        return 0.0


def get_rotation(stream):
    side_data = stream.get("side_data_list", [])
    for sd in side_data:
        if "rotation" in sd:
            return int(sd["rotation"])
    tags = stream.get("tags", {})
    if "rotate" in tags:
        try:
            return int(tags["rotate"])
        except ValueError:
            pass
    return 0


def main():
    parser = argparse.ArgumentParser(description="Probe video metadata via ffprobe into normalized JSON.")
    parser.add_argument("video", help="path to input video")
    parser.add_argument("--out", required=True, help="path to write probe.json")
    args = parser.parse_args()

    data = run_ffprobe(args.video)

    fmt = data.get("format", {})
    streams = data.get("streams", [])
    video_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    audio_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)

    if video_stream is None:
        sys.exit("error: no video stream found")

    duration_s = float(fmt.get("duration", video_stream.get("duration", 0.0)) or 0.0)
    width = int(video_stream.get("width", 0))
    height = int(video_stream.get("height", 0))
    rotation = get_rotation(video_stream)

    # A +-90/270 rotation swaps effective display dimensions.
    disp_w, disp_h = (height, width) if abs(rotation) in (90, 270) else (width, height)

    if disp_w == disp_h:
        orientation = "square"
    elif disp_w > disp_h:
        orientation = "horizontal"
    else:
        orientation = "vertical"

    out = {
        "path": args.video,
        "duration_s": round(duration_s, 3),
        "fps": parse_fps(video_stream.get("avg_frame_rate", "0/1")),
        "width": width,
        "height": height,
        "rotation": rotation,
        "has_audio": audio_stream is not None,
        "audio_sample_rate": int(audio_stream["sample_rate"]) if audio_stream and audio_stream.get("sample_rate") else None,
        "aspect": f"{disp_w}x{disp_h}",
        "orientation": orientation,
    }

    try:
        with open(args.out, "w") as f:
            json.dump(out, f, indent=2)
    except OSError as e:
        sys.exit(f"error: could not write output file: {e}")

    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
