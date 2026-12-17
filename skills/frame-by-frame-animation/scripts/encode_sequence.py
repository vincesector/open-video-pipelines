#!/usr/bin/env python3
import argparse
import json
import re
import shutil
import subprocess
from pathlib import Path


NUMBER = re.compile(r"(\d+)(?=\.[^.]+$)")


def main() -> None:
    parser = argparse.ArgumentParser(description="Encode a numbered PNG drawing sequence as a silent H.264 MP4.")
    parser.add_argument("frame_dir", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--pattern", default="frame-%04d.png")
    parser.add_argument("--glob", default="frame-*.png")
    parser.add_argument("--drawing-fps", type=float, required=True)
    parser.add_argument("--display-fps", type=float, default=24)
    parser.add_argument("--crf", type=int, default=17)
    args = parser.parse_args()

    for executable in ("ffmpeg", "ffprobe"):
        if not shutil.which(executable):
            parser.error(f"{executable} is required")
    files = []
    for path in args.frame_dir.glob(args.glob):
        match = NUMBER.search(path.name)
        if match:
            files.append((int(match.group(1)), path))
    if not files:
        parser.error(f"no numbered frames matching {args.glob!r} in {args.frame_dir}")
    files.sort()
    start_number = files[0][0]
    args.output.parent.mkdir(parents=True, exist_ok=True)

    subprocess.run(
        [
            "ffmpeg", "-v", "error", "-y",
            "-framerate", str(args.drawing_fps),
            "-start_number", str(start_number),
            "-i", str(args.frame_dir / args.pattern),
            "-an", "-c:v", "libx264", "-preset", "slow", "-crf", str(args.crf),
            "-pix_fmt", "yuv420p", "-r", str(args.display_fps), "-movflags", "+faststart",
            str(args.output),
        ],
        check=True,
    )
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(args.output)],
        check=True,
        capture_output=True,
        text=True,
    )
    metadata = json.loads(result.stdout)
    report_path = args.output.with_suffix(args.output.suffix + ".probe.json")
    report_path.write_text(json.dumps(metadata, indent=2) + "\n")
    print(json.dumps({"output": str(args.output.resolve()), "probe": str(report_path.resolve())}, indent=2))


if __name__ == "__main__":
    main()
