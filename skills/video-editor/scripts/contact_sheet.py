#!/usr/bin/env python3
"""Extract frames from a video and tile them into contact sheets for QA review.

This is the QA sweep tool: review EVERY sheet before delivering any render.

Uses ffmpeg for frame extraction and `magick +append` / `magick -append` for
tiling, explicitly NOT `magick montage`, which fails wanting fonts on this Mac.
"""
import argparse
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def die(code, msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(code)


def run_magick(cmd):
    try:
        subprocess.run(cmd, check=True, capture_output=True, text=True)
    except FileNotFoundError:
        die(2, "magick not found on PATH")
    except subprocess.CalledProcessError as e:
        detail = e.stderr.strip().splitlines()[-1] if e.stderr and e.stderr.strip() else "unknown error"
        die(1, f"magick failed: {detail}")


def extract_frames(video, tmpdir, fps, width):
    pattern = os.path.join(tmpdir, "f_%05d.jpg")
    cmd = ["ffmpeg", "-v", "error", "-i", video, "-vf", f"fps={fps},scale={width}:-1", pattern, "-y"]
    try:
        subprocess.run(cmd, check=True, capture_output=True, text=True)
    except FileNotFoundError:
        die(2, "ffmpeg not found on PATH")
    except subprocess.CalledProcessError as e:
        detail = e.stderr.strip().splitlines()[-1] if e.stderr and e.stderr.strip() else "unknown error"
        die(1, f"ffmpeg failed: {detail}")
    return sorted(Path(tmpdir).glob("f_*.jpg"))


def label_frame(path, index, fps):
    t = index / fps
    minutes, seconds = divmod(int(t), 60)
    text = f"{minutes}:{seconds:02d}"
    img = Image.open(path).convert("RGB")
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default()
    bbox = draw.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    pad = 3
    draw.rectangle([0, img.height - th - 2 * pad, tw + 2 * pad, img.height], fill=(0, 0, 0))
    draw.text((pad, img.height - th - pad), text, fill=(255, 255, 255), font=font)
    img.save(path)


def main():
    parser = argparse.ArgumentParser(
        description="Extract frames from a video and tile them into contact sheets for QA review."
    )
    parser.add_argument("video", help="input video path")
    parser.add_argument("--out-dir", required=True, help="directory to write sheet_NNN.png files")
    parser.add_argument("--fps", type=float, default=1, help="frame sample rate in frames per second (default 1)")
    parser.add_argument("--cols", type=int, default=4, help="tile columns per sheet (default 4)")
    parser.add_argument("--rows", type=int, default=4, help="tile rows per sheet (default 4)")
    parser.add_argument("--width", type=int, default=480, help="scaled frame width in pixels (default 480)")
    args = parser.parse_args()

    if not os.path.exists(args.video):
        die(1, f"input video not found: {args.video}")

    os.makedirs(args.out_dir, exist_ok=True)
    per_sheet = args.cols * args.rows

    with tempfile.TemporaryDirectory() as tmpdir:
        frames = extract_frames(args.video, tmpdir, args.fps, args.width)
        if not frames:
            die(1, "ffmpeg produced no frames")

        for i, frame in enumerate(frames):
            label_frame(frame, i, args.fps)

        tile_w, tile_h = Image.open(frames[0]).size
        black_tile = os.path.join(tmpdir, "black.jpg")
        Image.new("RGB", (tile_w, tile_h), (0, 0, 0)).save(black_tile)

        sheet_paths = []
        chunks = [frames[i:i + per_sheet] for i in range(0, len(frames), per_sheet)]
        for sheet_idx, chunk in enumerate(chunks, start=1):
            row_groups = [
                chunk[r * args.cols:(r + 1) * args.cols]
                for r in range(args.rows) if r * args.cols < len(chunk)
            ]
            last_row = row_groups[-1]
            if len(last_row) < args.cols:
                row_groups[-1] = last_row + [black_tile] * (args.cols - len(last_row))

            row_paths = []
            for row_idx, row in enumerate(row_groups):
                row_out = os.path.join(tmpdir, f"sheet{sheet_idx}_row{row_idx}.jpg")
                run_magick(["magick"] + [str(f) for f in row] + ["+append", row_out])
                row_paths.append(row_out)

            sheet_out = os.path.join(args.out_dir, f"sheet_{sheet_idx:03d}.png")
            run_magick(["magick"] + row_paths + ["-append", sheet_out])
            sheet_paths.append(sheet_out)

    print(f"{len(sheet_paths)} sheets")
    for p in sheet_paths:
        print(p)


if __name__ == "__main__":
    main()
