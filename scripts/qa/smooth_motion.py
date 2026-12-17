#!/usr/bin/env python3
"""Smooth-motion QA gate: a slow zoom or drift on text must move every frame, evenly.

Chrome re-rasterizes text at every new scale and snaps glyphs to whole pixels, so a slow push (e.g. scale
0.95 -> 1.015 over 10 s) holds still for a few frames and then jumps. It reads as text "coming out of a step".
Fix in Remotion: put the slowly scaled/moved layer on its own compositing layer:
    transform: `scale(${s}) translateZ(0)`, willChange: "transform", backfaceVisibility: "hidden"

This measures a region (headline box) frame to frame with subpixel phase correlation, over a span where the only
motion is the slow drift (no entrances, no cuts), and fails when frames stall or steps are uneven.

    python3 smooth_motion.py video.mp4 --box x0 y0 x1 y1 [--from N] [--to N]
Example, before the fix: 29% of frames stalled, 13 uneven steps (FAIL). After: 0%, 0, steady 0.04 px/frame (PASS).
"""
import argparse, subprocess, sys
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("video")
ap.add_argument("--box", nargs=4, type=int, required=True, metavar=("X0", "Y0", "X1", "Y1"))
ap.add_argument("--from", dest="f0", type=int, default=0)
ap.add_argument("--to", dest="f1", type=int, default=None, help="last frame (exclusive); stop before end cards and big moves")
ap.add_argument("--max-stalled", type=float, default=2.0, help="max %% of frames with no motion")
ap.add_argument("--max-uneven", type=int, default=0)
a = ap.parse_args()

w, h = map(int, subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                                "-of", "csv=p=0", a.video], capture_output=True, text=True).stdout.strip().split(","))
x0, y0, x1, y1 = a.box
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", a.video, "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True).stdout
fr = np.frombuffer(raw, np.uint8).reshape(-1, h, w)[a.f0:a.f1, y0:y1, x0:x1].astype(float)


def shift(p, q):
    R = np.fft.fft2(p - p.mean()) * np.conj(np.fft.fft2(q - q.mean()))
    r = np.fft.ifft2(R / (np.abs(R) + 1e-9)).real
    i, j = np.unravel_index(np.argmax(r), r.shape)
    sub = lambda c, k, n: (c[(k - 1) % n] - c[(k + 1) % n]) / (2 * (c[(k - 1) % n] - 2 * c[k] + c[(k + 1) % n]) + 1e-12)
    dy, dx = sub(r[:, j], i, r.shape[0]), sub(r[i, :], j, r.shape[1])
    i = i if i < r.shape[0] // 2 else i - r.shape[0]
    j = j if j < r.shape[1] // 2 else j - r.shape[1]
    return i + dy, j + dx


d = np.array([shift(fr[k + 1], fr[k]) for k in range(len(fr) - 1)])
mag = np.hypot(d[:, 0], d[:, 1])
dev = np.abs(mag - np.convolve(mag, np.ones(9) / 9, "same"))[4:-4]
stalled = 100 * np.mean(mag < 0.02)
uneven = int(np.sum(dev > 0.25))
ok = stalled <= a.max_stalled and uneven <= a.max_uneven
print(f"{'PASS' if ok else 'FAIL'} smooth_motion: {len(fr)} frames, mean step {mag.mean():.3f} px, stalled {stalled:.0f}%, "
      f"uneven steps {uneven}, worst {dev.max():.2f} px")
sys.exit(0 if ok else 1)
