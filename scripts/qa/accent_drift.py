#!/usr/bin/env python3
"""Colour gate: how far a flat accent area in a delivered video lands from its hex.

Decodes frames the way a player does (the file's own matrix and range tags, an untagged matrix read as
BT.709 as players do for HD, chroma interpolated rather than repeated), keeps the pixels near the accent,
erodes that mask so anti-aliased edges and 4:2:0 chroma bleed drop out, and compares the median colour
with the hex in CIEDE2000. A render encoded with one matrix and tagged or exported as another moves every
colour by 4 to 7 dE00; a correct chain lands near 1 on a thin line and under 0.5 on a large area. A thin
or moving element reads differently frame to frame, so give a range and the gate takes the median.

  accent_drift.py VIDEO --accent '#3FD9B5' [--frames N | A-B[:step]] [--crop x:y:w:h] [--max 2] [--erode 2]

Exits 1 when the median drift is over --max or a frame keeps fewer than --min-px pixels. Standard library
only, so the selftest needs nothing beyond python3 and ffmpeg.
"""
import argparse
import json
import math
import subprocess
import sys

MATRIX = {"bt709": "bt709", "bt470bg": "bt601", "smpte170m": "bt601", "bt2020nc": "bt2020"}


def probe(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries",
                          "stream=width,height,color_space,color_range,nb_read_packets", "-of", "json", path],
                         capture_output=True, text=True, check=True).stdout
    return json.loads(out)["streams"][0]


def lab(rgb):
    lin = [c / 255 / 12.92 if c / 255 <= 0.04045 else ((c / 255 + 0.055) / 1.055) ** 2.4 for c in rgb]
    m = ((0.4124564, 0.3575761, 0.1804375), (0.2126729, 0.7151522, 0.0721750), (0.0193339, 0.1191920, 0.9503041))
    xyz = [sum(m[i][j] * lin[j] for j in range(3)) / w for i, w in enumerate((0.95047, 1.0, 1.08883))]
    f = [v ** (1 / 3) if v > 216 / 24389 else (24389 / 27 * v + 16) / 116 for v in xyz]
    return 116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])


def de00(c1, c2):
    (L1, a1, b1), (L2, a2, b2) = lab(c1), lab(c2)
    cb = (math.hypot(a1, b1) + math.hypot(a2, b2)) / 2
    g = 0.5 * (1 - math.sqrt(cb ** 7 / (cb ** 7 + 25 ** 7)))
    a1p, a2p = a1 * (1 + g), a2 * (1 + g)
    c1p, c2p = math.hypot(a1p, b1), math.hypot(a2p, b2)
    h1 = math.degrees(math.atan2(b1, a1p)) % 360
    h2 = math.degrees(math.atan2(b2, a2p)) % 360
    dh = h2 - h1
    dh = dh - 360 if dh > 180 else dh + 360 if dh < -180 else dh
    if c1p * c2p == 0:
        dh = 0
    dH = 2 * math.sqrt(c1p * c2p) * math.sin(math.radians(dh / 2))
    lb, cbp = (L1 + L2) / 2, (c1p + c2p) / 2
    if c1p * c2p == 0:
        hb = h1 + h2
    elif abs(h1 - h2) <= 180:
        hb = (h1 + h2) / 2
    else:
        hb = (h1 + h2 + 360) / 2 if h1 + h2 < 360 else (h1 + h2 - 360) / 2
    t = (1 - 0.17 * math.cos(math.radians(hb - 30)) + 0.24 * math.cos(math.radians(2 * hb))
         + 0.32 * math.cos(math.radians(3 * hb + 6)) - 0.20 * math.cos(math.radians(4 * hb - 63)))
    sl = 1 + 0.015 * (lb - 50) ** 2 / math.sqrt(20 + (lb - 50) ** 2)
    sc, sh = 1 + 0.045 * cbp, 1 + 0.015 * cbp * t
    rt = -2 * math.sqrt(cbp ** 7 / (cbp ** 7 + 25 ** 7)) * math.sin(math.radians(60 * math.exp(-(((hb - 275) / 25) ** 2))))
    dL, dC = L2 - L1, c2p - c1p
    return math.sqrt((dL / sl) ** 2 + (dC / sc) ** 2 + (dH / sh) ** 2 + rt * (dC / sc) * (dH / sh))


def erode(mask, keep, w, h, r):
    """The set pixels whose whole (2r+1)^2 block is set."""
    offs = [dy * w + dx for dy in range(-r, r + 1) for dx in range(-r, r + 1)]
    return [i for i in keep if r <= i % w < w - r and r <= i // w < h - r and all(mask[i + o] for o in offs)]


def frame_drift(a, n, matrix, rng, want, crop):
    x, y, w, h = crop
    vf = (f"select=eq(n\\,{n}),crop={w}:{h}:{x}:{y},scale=in_color_matrix={matrix}:in_range={rng}:out_range=full"
          ":flags=bicubic+accurate_rnd+full_chroma_int,format=rgb24")
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", a.video, "-vf", vf, "-frames:v", "1", "-f", "rawvideo", "-"],
                         capture_output=True, check=True).stdout
    if len(raw) != w * h * 3:
        sys.exit(f"accent drift: could not decode frame {n} of {a.video}")
    mask = bytearray(w * h)
    near = [i for i in range(w * h)
            if abs(raw[3 * i] - want[0]) + abs(raw[3 * i + 1] - want[1]) + abs(raw[3 * i + 2] - want[2]) <= a.near]
    for i in near:
        mask[i] = 1
    keep = erode(mask, near, w, h, a.erode)
    if len(keep) < a.min_px:
        return len(keep), None, None
    got = tuple(sorted(raw[3 * i + c] for i in keep)[len(keep) // 2] for c in range(3))
    return len(keep), got, de00(want, got)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("video")
    ap.add_argument("--accent", required=True, help="#RRGGBB the area was drawn in")
    ap.add_argument("--frames", default="", help="N, or A-B[:step]; default the last frame")
    ap.add_argument("--crop", default="", help="x:y:w:h region to search, in frame pixels")
    ap.add_argument("--near", type=int, default=90, help="max |R|+|G|+|B| distance from the accent to count as accent")
    ap.add_argument("--erode", type=int, default=2)
    ap.add_argument("--max", type=float, default=2.0, help="largest dE00 that passes")
    ap.add_argument("--min-px", type=int, default=200)
    a = ap.parse_args()

    want = tuple(int(a.accent.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4))
    s = probe(a.video)
    tag = s.get("color_space") or "unknown"
    matrix = MATRIX.get(tag, "bt709")
    rng = "full" if s.get("color_range") in ("pc", "jpeg") else "tv"
    last = int(s["nb_read_packets"]) - 1
    if not a.frames:
        frames = [last]
    elif "-" in a.frames:
        span, _, step = a.frames.partition(":")
        lo, hi = (int(v) for v in span.split("-"))
        frames = list(range(lo, min(hi, last) + 1, int(step or 1)))
    else:
        frames = [int(a.frames)]
    crop = tuple(int(v) for v in a.crop.split(":")) if a.crop else (0, 0, int(s["width"]), int(s["height"]))
    reads = []
    for n in frames:
        px, got, d = frame_drift(a, n, matrix, rng, want, crop)
        if got is None:
            print(f"accent drift: FAIL, only {px} accent pixels in frame {n} (want {a.min_px}); the area is missing or far off colour")
            sys.exit(1)
        reads.append((d, n, px, got))
    reads.sort()
    d, n, px, got = reads[len(reads) // 2]
    ok = d <= a.max
    spread = f", {len(reads)} frames {reads[0][0]:.2f} to {reads[-1][0]:.2f}, median" if len(reads) > 1 else ""
    print(f"accent drift: {'PASS' if ok else 'FAIL'}, frame {n}, {px} px, decoded as {matrix}/{rng} (tag {tag}){spread}: "
          f"got #{got[0]:02X}{got[1]:02X}{got[2]:02X} want #{want[0]:02X}{want[1]:02X}{want[2]:02X}, dE00 {d:.2f} (gate {a.max:g})")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
