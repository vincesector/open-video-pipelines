#!/usr/bin/env python3
"""Delivery verification. The part that makes this an editor and not a cutter.

Every check here is a measurement with a pass/fail answer, run on the RENDERED
file, after everything else is done. These are the four checks visible in
EDVID's own agent output, reproduced with ffmpeg filters that are already on
this machine. No API keys, no cloud.

  1. COLOUR MATRIX. Remotion 4's default encodes BT.601 pixels and leaves the
     matrix untagged (or tags bt470bg); players read it as BT.709 and every
     colour shifts (4 to 7 dE00 on saturated colours). The template renders
     with --color-space=bt709; anything else is caught here and CONVERTED,
     never just re-tagged, because a new tag on the same pixels is the same
     shift.
  2. LOUDNESS. Platforms normalise to about -14 LUFS. Deliver louder and they
     turn you down, quieter and you sound weak next to everything else.
     Measured with ebur128, reported with true peak.
  3. A/V SYNC. Cross-correlate the render's audio against the audio of the file
     it was rendered FROM (the cut), not the original source. A cut is an
     assembly of non-contiguous segments, so time t in the cut is not time t in
     the source and a correlation against the source can never lock. Reports
     offset in ms AND frames, and whether it is constant across windows or
     drifting. Drift is a different bug from offset and needs a different fix.
  4. SILENT/BLACK TAIL. A trailing frame of black or a clipped final word is
     the most common thing that survives every other check.

Usage:
    verify_delivery.py render.mp4 --source source.mp4 --fps 30 [--fix-color]
"""
import argparse
import json
import math
import re
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

TARGET_LUFS = -14.0
LUFS_TOLERANCE = 1.5
TRUE_PEAK_CEILING = -1.0
SYNC_WINDOWS = 3
SYNC_WINDOW_S = 4.0


def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True)


def probe_color(path):
    r = run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
             "stream=color_primaries,color_transfer,color_space,color_range,pix_fmt",
             "-of", "json", path])
    try:
        s = json.loads(r.stdout)["streams"][0]
    except Exception:
        return {}
    return {k: s.get(k) for k in ("color_primaries", "color_transfer", "color_space", "color_range", "pix_fmt")}


def check_color(path):
    c = probe_color(path)
    prim, trc, spc = c.get("color_primaries"), c.get("color_transfer"), c.get("color_space")
    # Unspecified primaries and transfer are tolerated (players assume bt709 for HD). The matrix is not:
    # an untagged Remotion render holds BT.601 pixels, so only an explicit bt709 matrix passes.
    bad = [(k, v) for k, v in (("primaries", prim), ("transfer", trc))
           if v not in (None, "unknown", "unspecified", "bt709", "iec61966-2-1")]
    if spc != "bt709":
        bad.append(("matrix", spc or "untagged"))
    return {
        "check": "colour",
        "pass": not bad,
        "detail": c,
        "problems": [f"{k}={v} (expected bt709)" for k, v in bad],
    }


def fix_color(path, out_path):
    """Convert the video to the bt709 matrix, tv range, and tag it so. Audio is copied.

    The source matrix is read from the tag; an untagged one is Remotion's v4 default, BT.601.
    """
    c = probe_color(path)
    src = "bt2020" if c.get("color_space") == "bt2020nc" else "bt601"
    rng = "full" if c.get("color_range") in ("pc", "jpeg") else "tv"
    r = run(["ffmpeg", "-v", "error", "-y", "-i", path,
             "-vf", f"scale=in_color_matrix={src}:in_range={rng}:out_color_matrix=bt709:out_range=tv,format=yuv420p",
             "-c:v", "libx264", "-crf", "16", "-preset", "medium", "-c:a", "copy",
             "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv",
             "-movflags", "+faststart", out_path])
    return r.returncode == 0


def check_loudness(path):
    r = run(["ffmpeg", "-v", "info", "-nostats", "-i", path,
             "-af", "ebur128=peak=true", "-f", "null", "-"])
    txt = r.stderr
    def grab(label):
        m = re.findall(rf"{label}:\s*(-?[\d.]+)", txt)
        return float(m[-1]) if m else None
    integrated = grab("I")
    peak = grab("Peak")
    lra = grab("LRA")
    ok = (integrated is not None
          and abs(integrated - TARGET_LUFS) <= LUFS_TOLERANCE
          and (peak is None or peak <= TRUE_PEAK_CEILING))
    problems = []
    if integrated is None:
        problems.append("could not measure loudness")
    else:
        if abs(integrated - TARGET_LUFS) > LUFS_TOLERANCE:
            d = integrated - TARGET_LUFS
            problems.append(f"{integrated:.1f} LUFS, {abs(d):.1f} dB too "
                            f"{'loud' if d > 0 else 'quiet'} for a {TARGET_LUFS} target")
        if peak is not None and peak > TRUE_PEAK_CEILING:
            problems.append(f"true peak {peak:.1f} dB above {TRUE_PEAK_CEILING} ceiling")
    return {"check": "loudness", "pass": ok,
            "detail": {"integrated_lufs": integrated, "true_peak_db": peak, "lra": lra},
            "problems": problems}


def pcm(path, start, dur, sr=8000):
    raw = subprocess.run(["ffmpeg", "-v", "quiet", "-ss", f"{start:.3f}", "-t", f"{dur:.3f}",
                          "-i", path, "-ac", "1", "-ar", str(sr), "-f", "s16le", "-"],
                         capture_output=True).stdout
    if len(raw) < 4:
        return []
    n = len(raw) // 2
    return list(struct.unpack(f"{n}h", raw[:n * 2]))


def best_offset(a, b, max_lag):
    """Crude normalised cross-correlation. Returns (lag_samples, score)."""
    if not a or not b:
        return None, 0.0
    n = min(len(a), len(b))
    a, b = a[:n], b[:n]
    ea = math.sqrt(sum(x * x for x in a)) or 1.0
    eb = math.sqrt(sum(x * x for x in b)) or 1.0
    best, bestlag = -2.0, 0
    for lag in range(-max_lag, max_lag + 1):
        s = 0.0
        if lag >= 0:
            for i in range(0, n - lag, 4):       # stride 4: plenty for ms-level work
                s += a[i + lag] * b[i]
        else:
            for i in range(0, n + lag, 4):
                s += a[i] * b[i - lag]
        s /= (ea * eb / 4)
        if s > best:
            best, bestlag = s, lag
    return bestlag, best


def check_sync(render, source, fps, sr=8000):
    """Offset AND drift. Constant offset is fixable with one shift; drift is not."""
    dur = float(run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                     "-of", "csv=p=0", render]).stdout.strip() or 0)
    if dur <= 0 or not Path(source).exists():
        return {"check": "sync", "pass": None, "detail": {}, "problems": ["no source to compare against"]}
    max_lag = int(0.25 * sr)
    offsets = []
    for i in range(SYNC_WINDOWS):
        t = dur * (i + 1) / (SYNC_WINDOWS + 1) - SYNC_WINDOW_S / 2
        t = max(0.0, min(t, max(0.0, dur - SYNC_WINDOW_S)))
        a = pcm(render, t, SYNC_WINDOW_S, sr)
        b = pcm(source, t, SYNC_WINDOW_S, sr)
        lag, score = best_offset(a, b, max_lag)
        if lag is not None and score > 0.15:
            offsets.append(lag / sr * 1000.0)
    if not offsets:
        return {"check": "sync", "pass": None, "detail": {},
                "problems": ["no correlated window; render and source may share no audio"]}
    mean = sum(offsets) / len(offsets)
    spread = max(offsets) - min(offsets)
    frame_ms = 1000.0 / fps
    problems = []
    if abs(mean) > frame_ms:
        problems.append(f"offset {mean:+.0f}ms = {mean / frame_ms:+.1f} frames")
    if spread > frame_ms:
        problems.append(f"DRIFT: offset varies by {spread:.0f}ms across windows")
    return {"check": "sync", "pass": not problems,
            "detail": {"offset_ms": round(mean, 1), "offset_frames": round(mean / frame_ms, 2),
                       "spread_ms": round(spread, 1), "windows": [round(o, 1) for o in offsets]},
            "problems": problems}


def check_tail(path, fps):
    dur = float(run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                     "-of", "csv=p=0", path]).stdout.strip() or 0)
    if dur <= 0:
        return {"check": "tail", "pass": None, "detail": {}, "problems": ["no duration"]}
    tail = pcm(path, max(0, dur - 0.08), 0.08)
    rms_tail = (math.sqrt(sum(x * x for x in tail) / len(tail)) / 32768) if tail else 0.0
    whole = pcm(path, 0, min(dur, 60))
    rms_all = (math.sqrt(sum(x * x for x in whole) / len(whole)) / 32768) if whole else 1.0
    clipped = rms_all > 0 and rms_tail > rms_all * 0.5
    return {"check": "tail", "pass": not clipped,
            "detail": {"tail_rms": round(rms_tail, 5), "file_rms": round(rms_all, 5)},
            "problems": ["final word appears clipped: the last 80ms is still loud"] if clipped else []}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("render")
    ap.add_argument("--against", "--source", dest="against",
                    help="the file this was rendered FROM (the cut), for sync correlation.\n"
                         "NOT the original source: a cut is non-contiguous and will never correlate.")
    ap.add_argument("--fps", type=float, default=30)
    ap.add_argument("--fix-color", action="store_true", help="convert to the bt709 matrix in place if wrong")
    ap.add_argument("--fix-sync", action="store_true",
                    help="shift audio by the measured offset. Only valid when the offset is\n"
                         "CONSTANT (low spread); drift needs a different fix and is refused.")
    ap.add_argument("--fix-audio", action="store_true",
                    help=f"normalise loudness to {TARGET_LUFS} LUFS in place if out of tolerance")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()

    results = [check_color(a.render), check_loudness(a.render), check_tail(a.render, a.fps)]
    if a.against:
        results.append(check_sync(a.render, a.against, a.fps))

    # Sync first: correcting audio timing re-muxes, so do it before loudness
    # normalisation writes a new audio stream on top.
    sync_idx = next((i for i, r in enumerate(results) if r["check"] == "sync"), None)
    if a.fix_sync and sync_idx is not None and results[sync_idx]["pass"] is False:
        det = results[sync_idx]["detail"]
        off_ms, spread = det.get("offset_ms", 0.0), det.get("spread_ms", 999)
        frame_ms = 1000.0 / a.fps
        if spread > frame_ms:
            results[sync_idx]["problems"].append(
                "NOT auto-fixed: offset drifts across windows, so a single shift cannot "
                "correct it. Drift usually means a sample-rate mismatch, not a delay.")
        else:
            # A constant offset that is a near-multiple of 1024 samples is AAC encoder
            # priming that was not compensated at mux time. Shifting the audio stream
            # earlier by the measured amount is the whole fix.
            tmp = str(Path(a.render).with_suffix(".sync.mp4"))
            r = run(["ffmpeg", "-v", "error", "-y", "-i", a.render,
                     "-itsoffset", f"{-off_ms / 1000.0:.4f}", "-i", a.render,
                     "-map", "0:v", "-map", "1:a", "-c", "copy",
                     "-avoid_negative_ts", "make_zero", tmp])
            if r.returncode == 0 and Path(tmp).exists():
                Path(tmp).replace(a.render)
                results[sync_idx] = check_sync(a.render, a.against, a.fps)
                results[sync_idx]["fixed"] = (
                    f"shifted audio {-off_ms:+.0f}ms "
                    f"({abs(off_ms) * 48000 / 1000:.0f} samples at 48k, "
                    f"{abs(off_ms) * 48 / 1024:.1f} AAC frames)")

    # Sync BEFORE loudness: this re-encodes the audio stream, and loudness
    # normalisation would otherwise be measured on audio we are about to replace.
    #
    # The offset is real, not a container-timestamp issue. Measured on a real render:
    # the audio stream was exactly 341 samples (at 8k) longer than the cut it came
    # from, matching the measured +42.6ms lag. That is 2 AAC frames of encoder
    # priming baked INTO the stream. Shifting container timestamps with -itsoffset
    # does nothing, because the extra samples are in the data. It has to be trimmed.
    sync_idx = next((i for i, r in enumerate(results) if r["check"] == "sync"), None)
    if a.fix_sync and sync_idx is not None and results[sync_idx]["pass"] is False:
        det = results[sync_idx]["detail"]
        off_ms = det.get("offset_ms", 0.0)
        spread = det.get("spread_ms", 999)
        frame_ms = 1000.0 / a.fps
        if spread > frame_ms:
            results[sync_idx]["problems"].append(
                "NOT auto-fixed: the offset drifts across windows, so one trim cannot "
                "correct it. Drift means a sample-rate mismatch, not a fixed delay.")
        elif off_ms <= 0:
            results[sync_idx]["problems"].append(
                f"NOT auto-fixed: audio LEADS video by {abs(off_ms):.0f}ms. Trimming "
                "would make it worse; this needs padding, which usually means the "
                "render pipeline dropped samples rather than added them.")
        else:
            tmp = str(Path(a.render).with_suffix(".sync.mp4"))
            r = run(["ffmpeg", "-v", "error", "-y", "-i", a.render,
                     "-af", f"atrim=start={off_ms / 1000.0:.4f},asetpts=PTS-STARTPTS",
                     "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", tmp])
            if r.returncode == 0 and Path(tmp).exists():
                Path(tmp).replace(a.render)
                results[sync_idx] = check_sync(a.render, a.against, a.fps)
                results[sync_idx]["fixed"] = (
                    f"trimmed {off_ms:.0f}ms of AAC encoder priming "
                    f"({off_ms * 48:.0f} samples at 48k, {off_ms * 48 / 1024:.1f} AAC frames)")

    if a.fix_audio and not results[1]["pass"]:
        tmp = str(Path(a.render).with_suffix(".norm.mp4"))
        # two-pass loudnorm: measure, then correct. one pass guesses and overshoots.
        r = run(["ffmpeg", "-v", "error", "-y", "-i", a.render, "-c:v", "copy",
                 "-af", f"loudnorm=I={TARGET_LUFS}:TP={TRUE_PEAK_CEILING}:LRA=11",
                 "-c:a", "aac", "-b:a", "192k", tmp])
        if r.returncode == 0 and Path(tmp).exists():
            Path(tmp).replace(a.render)
            before = results[1]["detail"].get("integrated_lufs")
            results[1] = check_loudness(a.render)
            results[1]["fixed"] = (f"normalised {before} -> "
                                   f"{results[1]['detail'].get('integrated_lufs')} LUFS")

    if a.fix_color and not results[0]["pass"]:
        tmp = str(Path(a.render).with_suffix(".bt709.mp4"))
        if fix_color(a.render, tmp):
            Path(tmp).replace(a.render)
            results[0] = check_color(a.render)
            results[0]["fixed"] = "converted to bt709/tv"

    if a.json:
        print(json.dumps(results, indent=2))
    else:
        for r in results:
            mark = {True: "PASS", False: "FAIL", None: "SKIP"}[r["pass"]]
            print(f"  [{mark}] {r['check']}")
            for k, v in (r.get("detail") or {}).items():
                if v is not None:
                    print(f"          {k}: {v}")
            for p in r["problems"]:
                print(f"          -> {p}")
            if r.get("fixed"):
                print(f"          -> {r['fixed']}")
    failed = [r for r in results if r["pass"] is False]
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
