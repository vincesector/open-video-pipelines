#!/usr/bin/env python3
"""Composite an asset PNG over a checkerboard and a solid plate color for QA.

Produces two images: one over a checkerboard (reveals transparency and edge
cleanliness) and one over a solid plate matching the scene background color
(reveals wrong-subject issues and edge fringe in context). Review both before
using an asset in a comp.
"""
import argparse
import os
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def die(code, msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(code)


def parse_hex_color(s):
    s = s.strip().lstrip("#")
    if len(s) != 6:
        die(1, f"invalid hex color: {s}")
    try:
        return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))
    except ValueError:
        die(1, f"invalid hex color: {s}")


def make_checkerboard(width, height, size=24, color_a=(204, 204, 204), color_b=(255, 255, 255)):
    img = Image.new("RGB", (width, height))
    draw = ImageDraw.Draw(img)
    for y in range(0, height, size):
        for x in range(0, width, size):
            color = color_a if ((x // size) + (y // size)) % 2 == 0 else color_b
            draw.rectangle([x, y, x + size, y + size], fill=color)
    return img.convert("RGBA")


def draw_label(img, text):
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default()
    bbox = draw.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    pad = 4
    draw.rectangle([0, 0, tw + 2 * pad, th + 2 * pad], fill=(0, 0, 0, 220))
    draw.text((pad, pad), text, fill=(255, 255, 255, 255), font=font)


def main():
    parser = argparse.ArgumentParser(
        description="Composite an asset over a checkerboard and a solid plate color for QA review."
    )
    parser.add_argument("asset", help="asset PNG path (with alpha)")
    parser.add_argument("--out-dir", required=True, help="directory to write the two QA composites")
    parser.add_argument("--plate-color", default="#F3EEE3", help="solid plate hex color, the scene background (default #F3EEE3)")
    parser.add_argument("--label", help="text to draw in the top-left corner of both composites")
    args = parser.parse_args()

    try:
        asset_img = Image.open(args.asset).convert("RGBA")
    except OSError as e:
        die(1, f"could not open asset: {e}")

    os.makedirs(args.out_dir, exist_ok=True)
    name = Path(args.asset).stem

    margin = 1.10
    canvas_w = max(1, round(asset_img.width * margin))
    canvas_h = max(1, round(asset_img.height * margin))
    pos = ((canvas_w - asset_img.width) // 2, (canvas_h - asset_img.height) // 2)

    checker = make_checkerboard(canvas_w, canvas_h)
    checker.paste(asset_img, pos, asset_img)

    plate_color = parse_hex_color(args.plate_color) + (255,)
    plate = Image.new("RGBA", (canvas_w, canvas_h), plate_color)
    plate.paste(asset_img, pos, asset_img)

    if args.label:
        draw_label(checker, args.label)
        draw_label(plate, args.label)

    checker_out = os.path.join(args.out_dir, f"{name}_checker.png")
    plate_out = os.path.join(args.out_dir, f"{name}_plate.png")

    try:
        checker.save(checker_out)
        plate.save(plate_out)
    except OSError as e:
        die(1, f"could not write output file: {e}")

    print(checker_out)
    print(plate_out)


if __name__ == "__main__":
    main()
