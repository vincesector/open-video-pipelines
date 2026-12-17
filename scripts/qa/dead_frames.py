#!/usr/bin/env python3
"""The "no dead frames" QA gate, from a kinetic-film workflow.

Decodes a video to a downscaled (320px wide) greyscale raw stream via ffmpeg and
measures frame-to-frame mean absolute difference (MAD) in numpy. No OpenCV, no
frame buffering beyond the current and previous frame, so it streams fine
through a 2560x1440 10-minute file.

A frame is "still" when its MAD vs the previous frame is below STILL_MAD. That
threshold is calibrated, not guessed: on real 320-wide greyscale H.264 renders,
encoder/compression noise alone produces a MAD floor of ~0.05-0.3 even on a
genuinely frozen frame (checked on real renders, see
scripts/README.md). 0.3 sits just above that noise floor with margin, while
staying well below real motion (median MAD ~0.7-1.3 on moving shots). Lower it
and encoder noise starts registering as "motion"; raise it and slow eased
motion gets missed.

This gate is built for animation/motion-graphics renders. A talking-head shot
of a person speaking is never truly still (breathing, blinking, micro head
movement), so a high still% on talking-head footage is normal, not a defect.
Run this on animation/motion-graphics cuts, not on raw talking-head footage.
"""
import argparse
import json
import subprocess
import sys

import numpy as np

ANALYSIS_WIDTH = 320
STILL_MAD = 0.3          # calibrated noise floor, see module docstring
CUT_MAD = 8.0            # calibrated against a real render's p90 (see scripts/README.md)
CUT_MERGE_GAP = 0.25      # seconds; consecutive elevated frames within this gap = one cut event


def probe(video):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0",
         "-show_entries", "stream=width,height,r_frame_rate,duration",
         "-of", "csv=p=0", video],
        capture_output=True, text=True, check=True,
    ).stdout.strip()
    parts = [p for p in out.split(",") if p]
    width, height = int(parts[0]), int(parts[1])
    num, den = parts[2].split("/")
    fps = float(num) / float(den)
    duration = float(parts[3]) if len(parts) > 3 else None
    return width, height, fps, duration


def read_exact(stream, n):
    buf = bytearray()
    while len(buf) < n:
        chunk = stream.read(n - len(buf))
        if not chunk:
            return None
        buf += chunk
    return bytes(buf)


def frame_diffs(video, start, end, width, height):
    out_h = int(round(height * ANALYSIS_WIDTH / width))
    if out_h % 2:
        out_h += 1
    frame_bytes = ANALYSIS_WIDTH * out_h

    cmd = ["ffmpeg", "-v", "error"]
    if start is not None:
        cmd += ["-ss", str(start)]
    cmd += ["-i", video]
    if end is not None:
        cmd += ["-t", str(end - (start or 0))]
    cmd += ["-vf", f"scale={ANALYSIS_WIDTH}:{out_h}", "-f", "rawvideo", "-pix_fmt", "gray", "-"]

    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    prev = None
    diffs = []
    frame_count = 0
    while True:
        buf = read_exact(proc.stdout, frame_bytes)
        if buf is None:
            break
        cur = np.frombuffer(buf, dtype=np.uint8).reshape(out_h, ANALYSIS_WIDTH).astype(np.int16)
        frame_count += 1
        if prev is not None:
            diffs.append(float(np.abs(cur - prev).mean()))
        prev = cur
    proc.stdout.close()
    stderr = proc.stderr.read()
    proc.wait()
    if proc.returncode != 0:
        sys.stderr.write(stderr.decode(errors="replace"))
        raise RuntimeError(f"ffmpeg exited {proc.returncode}")
    return np.array(diffs), frame_count


def find_holds(diffs, fps, base_t, max_hold):
    """Runs of consecutive still frames. Returns (longest_hold, holds_over_max)."""
    holds = []
    run_start = None
    for i, d in enumerate(diffs):
        still = d < STILL_MAD
        if still and run_start is None:
            run_start = i
        elif not still and run_start is not None:
            holds.append((run_start, i))
            run_start = None
    if run_start is not None:
        holds.append((run_start, len(diffs)))

    def hold_info(run):
        s, e = run
        start_t = base_t + s / fps
        end_t = base_t + e / fps
        return {"start": round(start_t, 2), "end": round(end_t, 2), "duration": round(end_t - start_t, 2)}

    hold_infos = [hold_info(r) for r in holds]
    longest = max(hold_infos, key=lambda h: h["duration"]) if hold_infos else None
    over = [h for h in hold_infos if h["duration"] > max_hold]
    return longest, over


def find_cuts(diffs, fps, base_t):
    """Coalesce consecutive big-spike frames into discrete cut events."""
    events = []
    last_t = None
    for i, d in enumerate(diffs):
        if d > CUT_MAD:
            t = base_t + (i + 1) / fps
            if last_t is not None and t - last_t <= CUT_MERGE_GAP:
                last_t = t
                continue
            events.append(round(t, 2))
            last_t = t
    return events


def main():
    ap = argparse.ArgumentParser(description="No-dead-frames QA gate (kinetic-film method)")
    ap.add_argument("video")
    ap.add_argument("--json", help="write full report to this path")
    ap.add_argument("--max-still", type=float, default=40.0, help="fail if %% still frames exceeds this (default 40)")
    ap.add_argument("--max-hold", type=float, default=0.6, help="fail if any hold exceeds this many seconds (default 0.6)")
    ap.add_argument("--start", type=float, help="only check from this many seconds in")
    ap.add_argument("--end", type=float, help="only check up to this many seconds")
    args = ap.parse_args()

    width, height, fps, duration = probe(args.video)
    diffs, frame_count = frame_diffs(args.video, args.start, args.end, width, height)
    base_t = args.start or 0.0
    window_duration = len(diffs) / fps

    still_pct = float(100.0 * (diffs < STILL_MAD).mean()) if len(diffs) else 0.0
    longest_hold, holds_over = find_holds(diffs, fps, base_t, args.max_hold)
    cuts = find_cuts(diffs, fps, base_t)
    cuts_per_10s = len(cuts) / window_duration * 10 if window_duration else 0.0

    passed = bool(still_pct <= args.max_still) and (longest_hold is None or longest_hold["duration"] <= args.max_hold)

    report = {
        "video": args.video,
        "window": {"start": base_t, "end": base_t + window_duration},
        "frame_count": frame_count,
        "fps": fps,
        "still_pct": round(still_pct, 1),
        "still_threshold_pct": args.max_still,
        "longest_hold": longest_hold,
        "max_hold_s": args.max_hold,
        "holds_over_max_hold": holds_over,
        "cuts": cuts,
        "cuts_per_10s": round(cuts_per_10s, 2),
        "pass": passed,
    }

    if args.json:
        with open(args.json, "w") as f:
            json.dump(report, f, indent=2)

    print(f"{args.video}")
    print(f"  window: {base_t:.1f}s - {base_t + window_duration:.1f}s ({frame_count} frames @ {fps:.2f}fps)")
    print(f"  still frames: {still_pct:.1f}% (threshold <= {args.max_still}%)")
    if longest_hold:
        print(f"  longest hold: {longest_hold['duration']:.2f}s at {longest_hold['start']:.2f}s (threshold <= {args.max_hold}s)")
    else:
        print("  longest hold: none")
    if holds_over:
        print(f"  holds over {args.max_hold}s: {len(holds_over)}")
        for h in holds_over:
            print(f"    {h['start']:.2f}s - {h['end']:.2f}s ({h['duration']:.2f}s)")
    print(f"  hard cuts: {len(cuts)} ({cuts_per_10s:.2f} per 10s, reported only, not gated)")
    print(f"  {'PASS' if passed else 'FAIL'}")

    sys.exit(0 if passed else 1)


if __name__ == "__main__":
    main()
