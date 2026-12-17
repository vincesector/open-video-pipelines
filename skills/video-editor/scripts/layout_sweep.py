#!/usr/bin/env python3
"""Sweep a video for a CANDIDATE layout classification (talking_head / screenshare / both).

CANDIDATE ONLY. This heuristic is genuinely fuzzy (brightness/edge/skin-tone stats,
never vision). The agent MUST visually confirm every run in layout.candidate.json
and write the final layout.json itself -- do not trust this script's labels blindly.

Usage: python3 layout_sweep.py <video> --out-dir <dir> [--interval 15]
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageFilter

# Region boxes as fractions of (width, height): (x0, y0, x1, y1)
REGIONS = {
    "top": (0.05, 0.02, 0.95, 0.10),
    "center": (0.25, 0.20, 0.75, 0.85),
    "corner_tl": (0.0, 0.0, 0.22, 0.22),
    "corner_tr": (0.78, 0.0, 1.0, 0.22),
    "corner_bl": (0.0, 0.78, 0.22, 1.0),
    "corner_br": (0.78, 0.78, 1.0, 1.0),
}

def get_duration(video):
    cmd = ["ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", video]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, check=True)
    except (FileNotFoundError, subprocess.CalledProcessError) as e:
        sys.exit(f"error: ffprobe failed to read duration: {e}")
    try:
        return float(json.loads(result.stdout)["format"]["duration"])
    except (KeyError, ValueError, json.JSONDecodeError):
        sys.exit("error: could not parse duration from ffprobe output")

def region_stats(img, box_frac):
    W, H = img.size
    x0, y0, x1, y1 = box_frac
    crop = img.crop((int(x0 * W), int(y0 * H), int(x1 * W), int(y1 * H)))
    gray = crop.convert("L")
    gpx = list(gray.getdata())
    n = len(gpx) or 1
    b_mean = sum(gpx) / n
    b_std = (sum((p - b_mean) ** 2 for p in gpx) / n) ** 0.5
    edge_density = sum(gray.filter(ImageFilter.FIND_EDGES).getdata()) / n

    rgb = list(crop.convert("RGB").getdata())
    rg = [r - g for r, g, b in rgb]
    yb = [0.5 * (r + g) - b for r, g, b in rgb]
    rg_mean, yb_mean = sum(rg) / n, sum(yb) / n
    rg_std = (sum((v - rg_mean) ** 2 for v in rg) / n) ** 0.5
    yb_std = (sum((v - yb_mean) ** 2 for v in yb) / n) ** 0.5
    colorfulness = (rg_std ** 2 + yb_std ** 2) ** 0.5 + 0.3 * (rg_mean ** 2 + yb_mean ** 2) ** 0.5
    skin_frac = sum(1 for r, g, b in rgb if r > 60 and r > g > b * 0.6 and (r - b) > 15) / n

    return {"brightness_mean": b_mean, "brightness_std": b_std, "edge_density": edge_density,
            "colorfulness": colorfulness, "skin_frac": skin_frac}

def classify(img):
    stats = {name: region_stats(img, box) for name, box in REGIONS.items()}
    top, center = stats["top"], stats["center"]
    corners = [stats[k] for k in ("corner_tl", "corner_tr", "corner_bl", "corner_br")]

    screenshare_signal = (top["brightness_mean"] > 120 and top["edge_density"] > 8) or \
        (center["edge_density"] > 10 and center["brightness_std"] > 40)
    talking_head_signal = center["skin_frac"] > 0.15 and center["edge_density"] < 8
    pip = max(corners, key=lambda c: c["skin_frac"])

    if pip["skin_frac"] > 0.20 and screenshare_signal:
        return "both", "medium" if pip["skin_frac"] > 0.3 else "low"
    if talking_head_signal and not screenshare_signal:
        return "talking_head", "medium" if center["skin_frac"] > 0.25 and center["edge_density"] < 5 else "low"
    if screenshare_signal:
        return "screenshare", "medium" if top["edge_density"] > 12 and top["brightness_mean"] > 140 else "low"
    # ambiguous fallback: pick weaker-evidence side, always low confidence
    return ("talking_head" if center["skin_frac"] * 50 >= center["edge_density"] else "screenshare"), "low"

def collapse_runs(frames):
    """Port of classify_frames.py's run-collapse/smoothing (lines ~70-99)."""
    runs = []
    cur = None
    for fr in frames:
        if cur is None or fr["label"] != cur["label"]:
            if cur:
                runs.append(cur)
            cur = {"start": fr["t"], "end": fr["t"], "label": fr["label"], "count": 1}
        else:
            cur["end"] = fr["t"]
            cur["count"] += 1
    if cur:
        runs.append(cur)

    smoothed = []
    for run in runs:
        if smoothed and run["count"] < 2 and smoothed[-1]["label"] != run["label"]:
            smoothed[-1]["end"] = run["end"]
        else:
            smoothed.append(run)

    merged = []
    for run in smoothed:
        if merged and merged[-1]["label"] == run["label"]:
            merged[-1]["end"] = run["end"]
        else:
            merged.append(run)
    for run in merged:
        run.pop("count", None)
    return merged

def main():
    parser = argparse.ArgumentParser(description="Extract frames and produce a CANDIDATE layout classification (agent must confirm).")
    parser.add_argument("video", help="path to input video")
    parser.add_argument("--out-dir", required=True, help="directory to write frames + layout.candidate.json")
    parser.add_argument("--interval", type=float, default=15.0, help="seconds between sampled frames (default 15)")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    duration = get_duration(args.video)
    interval = args.interval
    if duration <= 0:
        sys.exit("error: video duration is zero or unreadable")
    if duration / interval < 4:
        interval = duration / 4

    raw_pattern = out_dir / "_raw_%04d.jpg"
    cmd = ["ffmpeg", "-i", args.video, "-vf", f"fps=1/{interval},scale='min(960,iw)':-2", "-y", str(raw_pattern)]
    try:
        subprocess.run(cmd, capture_output=True, text=True, check=True)
    except FileNotFoundError:
        sys.exit("error: ffmpeg not found on PATH")
    except subprocess.CalledProcessError as e:
        sys.exit(f"error: ffmpeg frame extraction failed: {e.stderr.strip()[-300:]}")

    raw_frames = sorted(out_dir.glob("_raw_*.jpg"))
    if not raw_frames:
        sys.exit("error: no frames were extracted")

    frames = []
    for idx, raw in enumerate(raw_frames):
        t = round(idx * interval)
        final_name = f"frame_{t}s.jpg"
        final_path = out_dir / final_name
        raw.rename(final_path)
        img = Image.open(final_path).convert("RGB")
        label, confidence = classify(img)
        frames.append({"t": t, "file": final_name, "label": label, "confidence": confidence})

    runs = collapse_runs(frames)

    out = {"interval_s": round(interval, 3), "frames": frames, "runs": runs}
    out_path = out_dir / "layout.candidate.json"
    out_path.write_text(json.dumps(out, indent=2))

    print(f"CANDIDATE layout ({len(frames)} frames, interval={interval:.1f}s) -- agent must confirm visually\n")
    print(f"{'start':>6} {'end':>6}  {'label':<13} run")
    for r in runs:
        print(f"{r['start']:>6} {r['end']:>6}  {r['label']:<13}")
    print(f"\nwrote {out_path}")

if __name__ == "__main__":
    main()
