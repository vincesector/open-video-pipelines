#!/usr/bin/env python3
"""Blind A/B for the critic loop: shuffle our stills with real reference stills.

shuffle: copies every image into OUT as 01.png, 02.png ... in random order, resized to one common
         width, plus grid.jpg (numbered contact sheet). The key (which numbers are ours) goes to
         OUT.key.json, NEXT TO the folder, so the critic can be given OUT alone.
score:   compares the critic's guesses against the key and prints hits, misses and false alarms.

Usage:
  blind_ab.py shuffle --ours a.png b.png --refs r1.jpg r2.jpg --out critic/blind_r1 [--width 1080] [--seed N]
  blind_ab.py score --key critic/blind_r1.key.json --guesses 3,7,12
"""
import argparse
import json
import math
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def shuffle(args):
    items = [(p, "ours") for p in args.ours] + [(p, "ref") for p in args.refs]
    if not args.ours or not args.refs:
        sys.exit("need at least one --ours and one --refs image")
    random.Random(args.seed).shuffle(items)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    key = {}
    thumbs = []
    for i, (src, kind) in enumerate(items, 1):
        name = f"{i:02d}.png"
        im = Image.open(src).convert("RGB")
        im = im.resize((args.width, round(im.height * args.width / im.width)), Image.LANCZOS)
        im.save(out / name)
        key[name] = {"kind": kind, "source": str(Path(src).resolve())}
        thumbs.append((i, im))

    cols = math.ceil(math.sqrt(len(thumbs)))
    tw = 360
    th = max(round(im.height * tw / im.width) for _, im in thumbs)
    grid = Image.new("RGB", (cols * tw, math.ceil(len(thumbs) / cols) * (th + 40)), "white")
    draw = ImageDraw.Draw(grid)
    try:
        font = ImageFont.truetype("arial.ttf" if sys.platform == "win32" else "/System/Library/Fonts/Helvetica.ttc", 28)
    except OSError:
        font = ImageFont.load_default()
    for n, (i, im) in enumerate(thumbs):
        x, y = (n % cols) * tw, (n // cols) * (th + 40)
        grid.paste(im.resize((tw, round(im.height * tw / im.width))), (x, y + 40))
        draw.text((x + 8, y + 6), f"{i:02d}", fill="black", font=font)
    grid.save(out / "grid.jpg", quality=90)

    key_path = out.parent / f"{out.name}.key.json"
    key_path.write_text(json.dumps(key, indent=2))
    print(f"{len(items)} images ({len(args.ours)} ours, {len(args.refs)} refs) -> {out}/")
    print(f"key -> {key_path}  (do NOT give this path to the critic)")


def score(args):
    key = json.loads(Path(args.key).read_text())
    ours = {int(k.split(".")[0]) for k, v in key.items() if v["kind"] == "ours"}
    guesses = {int(g) for g in args.guesses.replace(" ", "").split(",") if g}
    caught = ours & guesses
    missed = ours - guesses
    false_alarms = guesses - ours
    print(f"ours: {len(ours)}  caught by critic: {len(caught)}  missed: {len(missed)}  false alarms: {len(false_alarms)}")
    print(f"missed (read as real): {sorted(missed)}")
    print(f"false alarms (real read as ours): {sorted(false_alarms)}")
    rate = len(missed) / len(ours) if ours else 0
    print(f"miss rate {rate:.0%}  (realism bar: at least 2 of 20, i.e. 10%) -> {'PASS' if rate >= 0.1 else 'FAIL'}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("shuffle")
    s.add_argument("--ours", nargs="+", default=[])
    s.add_argument("--refs", nargs="+", default=[])
    s.add_argument("--out", required=True)
    s.add_argument("--width", type=int, default=1080)
    s.add_argument("--seed", type=int)
    s.set_defaults(fn=shuffle)
    c = sub.add_parser("score")
    c.add_argument("--key", required=True)
    c.add_argument("--guesses", required=True, help="comma-separated image numbers the critic called ours")
    c.set_defaults(fn=score)
    args = ap.parse_args()
    args.fn(args)


if __name__ == "__main__":
    main()
