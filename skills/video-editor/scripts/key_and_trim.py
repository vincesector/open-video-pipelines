#!/usr/bin/env python3
"""Key a green-screen PNG to transparent, erode fringe, and trim to content.

Three ImageMagick steps: transparent-key the background color, erode the
alpha channel to kill green fringe baked into anti-aliased edges, then trim
to the content bounding box.
"""
import argparse
import os
import shutil
import subprocess
import sys
import tempfile


def die(code, msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(code)


def run_magick(cmd, step):
    try:
        subprocess.run(cmd, check=True, capture_output=True, text=True)
    except FileNotFoundError:
        die(2, "magick not found on PATH")
    except subprocess.CalledProcessError as e:
        detail = e.stderr.strip().splitlines()[-1] if e.stderr and e.stderr.strip() else "unknown error"
        die(1, f"magick {step} failed: {detail}")


def identify(path, fmt, step):
    try:
        result = subprocess.run(
            ["magick", "identify", "-format", fmt, path],
            capture_output=True, text=True, check=True,
        )
    except FileNotFoundError:
        die(2, "magick not found on PATH")
    except subprocess.CalledProcessError as e:
        detail = e.stderr.strip().splitlines()[-1] if e.stderr and e.stderr.strip() else "unknown error"
        die(1, f"magick {step} failed: {detail}")
    return result.stdout.strip()


def get_dims(path):
    w, h = identify(path, "%w %h", "identify").split()
    return int(w), int(h)


def main():
    parser = argparse.ArgumentParser(
        description="Key a green-screen PNG to transparent, erode fringe, and trim to content bbox."
    )
    parser.add_argument("input", help="input PNG path")
    parser.add_argument("output", help="output PNG path")
    parser.add_argument("--fuzz", type=float, default=28, help="magick -fuzz percent for the color key (default 28)")
    parser.add_argument("--erode", type=int, default=1, help="alpha erode radius in px, kills green fringe (default 1)")
    parser.add_argument("--color", default="srgb(0,177,64)", help="chroma key color to make transparent (default srgb(0,177,64))")
    parser.add_argument("--no-trim", action="store_true", help="skip trimming to the content bounding box")
    args = parser.parse_args()

    in_path = os.path.abspath(args.input)
    out_path = os.path.abspath(args.output)

    if not os.path.exists(in_path):
        die(1, f"input file not found: {in_path}")

    os.makedirs(os.path.dirname(out_path) or ".", exist_ok=True)
    in_w, in_h = get_dims(in_path)

    with tempfile.TemporaryDirectory() as tmpdir:
        keyed = os.path.join(tmpdir, "keyed.png")
        eroded = os.path.join(tmpdir, "eroded.png")

        run_magick(["magick", in_path, "-fuzz", f"{args.fuzz}%", "-transparent", args.color, keyed], "key")

        run_magick([
            "magick", keyed,
            "(", "+clone", "-alpha", "extract", "-morphology", "Erode", f"Disk:{args.erode}", ")",
            "-alpha", "off", "-compose", "CopyOpacity", "-composite", eroded,
        ], "erode")

        if args.no_trim:
            try:
                shutil.copy(eroded, out_path)
            except OSError as e:
                die(1, f"could not write output file: {e}")
        else:
            run_magick(["magick", eroded, "-trim", "+repage", out_path], "trim")

    if not os.path.exists(out_path):
        die(1, "output file was not created")

    channels = identify(out_path, "%[channels]", "identify").lower()
    if "a" not in channels:
        die(1, f"output has no alpha channel after keying (channels={channels})")

    out_w, out_h = get_dims(out_path)
    in_area = in_w * in_h
    out_area = out_w * out_h
    if in_area > 0 and out_area < 0.10 * in_area:
        print(f"warning: output bbox is {out_area / in_area:.1%} of input area, probable over-key", file=sys.stderr)

    print(f"{out_path} {out_w}x{out_h}")


if __name__ == "__main__":
    main()
