#!/usr/bin/env python3
import argparse
import hashlib
import json
import math
import re
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageOps, ImageStat


NUMBER = re.compile(r"(\d+)(?=\.[^.]+$)")


def numbered(path: Path) -> int | None:
    match = NUMBER.search(path.name)
    return int(match.group(1)) if match else None


def digest(path: Path) -> str:
    value = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            value.update(chunk)
    return value.hexdigest()


def difference(previous: Image.Image, current: Image.Image) -> float:
    diff = ImageChops.difference(previous.convert("RGB"), current.convert("RGB"))
    return sum(ImageStat.Stat(diff).mean) / (3 * 255)


def make_sheet(files: list[Path], output: Path, columns: int = 6, width: int = 300) -> None:
    if not files:
        return
    with Image.open(files[0]) as first:
        height = round(width * first.height / first.width)
    label_height = 26
    rows = math.ceil(len(files) / columns)
    sheet = Image.new("RGB", (columns * width, rows * (height + label_height)), "#222222")
    draw = ImageDraw.Draw(sheet)
    for index, path in enumerate(files):
        with Image.open(path) as frame:
            thumb = ImageOps.fit(frame.convert("RGB"), (width, height), method=Image.Resampling.LANCZOS)
        x = (index % columns) * width
        y = (index // columns) * (height + label_height)
        sheet.paste(thumb, (x, y))
        draw.text((x + 7, y + height + 4), path.name, fill="white")
    sheet.save(output, optimize=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate numbering and image properties, identify holds, and build contact sheets.")
    parser.add_argument("frame_dir", type=Path)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--glob", default="*.png")
    parser.add_argument("--overview-count", type=int, default=48)
    args = parser.parse_args()

    files = [path for path in args.frame_dir.glob(args.glob) if numbered(path) is not None]
    files.sort(key=lambda path: numbered(path) or -1)
    if not files:
        parser.error(f"no numbered images matching {args.glob!r} in {args.frame_dir}")

    args.output_dir.mkdir(parents=True, exist_ok=True)
    numbers = [numbered(path) for path in files]
    expected = list(range(numbers[0], numbers[-1] + 1))
    missing = sorted(set(expected) - set(numbers))
    duplicate_numbers = sorted({number for number in numbers if numbers.count(number) > 1})

    properties: dict[str, list[str]] = {}
    hashes: list[str] = []
    motion: list[dict] = []
    previous = None
    for index, path in enumerate(files):
        with Image.open(path) as frame:
            frame.load()
            key = f"{frame.width}x{frame.height}:{frame.mode}"
            properties.setdefault(key, []).append(path.name)
            if previous is not None:
                motion.append({"from": files[index - 1].name, "to": path.name, "normalized_mean_difference": difference(previous, frame)})
            previous = frame.copy()
        hashes.append(digest(path))

    holds = []
    start = 0
    for index in range(1, len(hashes) + 1):
        if index == len(hashes) or hashes[index] != hashes[start]:
            if index - start > 1:
                holds.append({"start": files[start].name, "end": files[index - 1].name, "length": index - start})
            start = index

    if len(files) <= args.overview_count:
        overview = files
    else:
        indexes = sorted({round(i * (len(files) - 1) / (args.overview_count - 1)) for i in range(args.overview_count)})
        overview = [files[index] for index in indexes]
    make_sheet(overview, args.output_dir / "overview.png")
    make_sheet(files, args.output_dir / "all-frames.png")

    errors = []
    if missing:
        errors.append("missing frame numbers")
    if duplicate_numbers:
        errors.append("duplicate frame numbers")
    if len(properties) != 1:
        errors.append("inconsistent image dimensions or modes")
    report = {
        "status": "PASS" if not errors else "FAIL",
        "frame_count": len(files),
        "first_number": numbers[0],
        "last_number": numbers[-1],
        "missing_numbers": missing,
        "duplicate_numbers": duplicate_numbers,
        "image_properties": {key: len(value) for key, value in properties.items()},
        "exact_duplicate_runs": holds,
        "motion": motion,
        "errors": errors,
    }
    report_path = args.output_dir / "sequence-validation.json"
    report_path.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({key: report[key] for key in ("status", "frame_count", "missing_numbers", "duplicate_numbers", "image_properties", "exact_duplicate_runs", "errors")}, indent=2))
    raise SystemExit(0 if not errors else 1)


if __name__ == "__main__":
    main()
