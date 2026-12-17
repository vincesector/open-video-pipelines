#!/usr/bin/env python3
import argparse
import json
import math
import shutil
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps


def command(args: list[str]) -> None:
    subprocess.run(args, check=True)


def probe(path: Path) -> dict:
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)],
        check=True,
        capture_output=True,
        text=True,
    )
    return json.loads(result.stdout)


def make_sheet(files: list[Path], output: Path, columns: int, thumb_width: int) -> None:
    if not files:
        return
    with Image.open(files[0]) as first:
        ratio = first.height / first.width
    thumb_height = round(thumb_width * ratio)
    label_height = 28
    rows = math.ceil(len(files) / columns)
    sheet = Image.new("RGB", (columns * thumb_width, rows * (thumb_height + label_height)), "#222222")
    draw = ImageDraw.Draw(sheet)
    for index, path in enumerate(files):
        with Image.open(path) as frame:
            thumb = ImageOps.fit(frame.convert("RGB"), (thumb_width, thumb_height), method=Image.Resampling.LANCZOS)
        x = (index % columns) * thumb_width
        y = (index // columns) * (thumb_height + label_height)
        sheet.paste(thumb, (x, y))
        draw.text((x + 8, y + thumb_height + 5), path.stem, fill="white")
    output.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(output, optimize=True)


def sampled(files: list[Path], count: int) -> list[Path]:
    if len(files) <= count:
        return files
    indexes = {round(i * (len(files) - 1) / (count - 1)) for i in range(count)}
    return [files[index] for index in sorted(indexes)]


def main() -> None:
    parser = argparse.ArgumentParser(description="Probe a motion-reference video, extract native frames, and build contact sheets.")
    parser.add_argument("video", type=Path)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--sheet-count", type=int, default=48)
    parser.add_argument("--columns", type=int, default=6)
    parser.add_argument("--thumb-width", type=int, default=320)
    args = parser.parse_args()

    if not args.video.is_file():
        parser.error(f"video not found: {args.video}")
    if args.sheet_count < 2:
        parser.error("--sheet-count must be at least 2")
    for executable in ("ffprobe", "ffmpeg"):
        if not shutil.which(executable):
            parser.error(f"{executable} is required")

    args.output_dir.mkdir(parents=True, exist_ok=True)
    frame_dir = args.output_dir / "reference-frames"
    sheet_dir = args.output_dir / "contact-sheets"
    frame_dir.mkdir(parents=True, exist_ok=True)
    if any(frame_dir.glob("frame-*.png")):
        parser.error(f"output already contains extracted frames: {frame_dir}")

    metadata = probe(args.video)
    (args.output_dir / "probe.json").write_text(json.dumps(metadata, indent=2) + "\n")
    command(["ffmpeg", "-v", "error", "-y", "-i", str(args.video), "-vsync", "0", str(frame_dir / "frame-%06d.png")])

    frames = sorted(frame_dir.glob("frame-*.png"))
    make_sheet(sampled(frames, args.sheet_count), sheet_dir / "overview.png", args.columns, args.thumb_width)
    make_sheet(frames, sheet_dir / "all-frames.png", args.columns, args.thumb_width)
    summary = {
        "source": str(args.video.resolve()),
        "extracted_frames": len(frames),
        "probe": str((args.output_dir / "probe.json").resolve()),
        "overview_sheet": str((sheet_dir / "overview.png").resolve()),
        "all_frames_sheet": str((sheet_dir / "all-frames.png").resolve()),
    }
    (args.output_dir / "analysis-summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
