#!/usr/bin/env python3
"""export_final.py <render.mp4> <final.mp4> [--lufs -14] [--tp -2.5]

The delivery file: h264 yuv420p, BT.709, tv range, voice at -14 LUFS (two-pass loudnorm), 48 kHz AAC. Then the sound
kit's audit runs on it, and the exit code is not 0 when loudness, true peak or clicks fail.
The true-peak target is below the -1.5 dBTP ceiling because the AAC encoder overshoots by up to 2 dB.
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
import vp_platform  # noqa: E402

BT709 = ["-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]


def probe(path, entry, count=False):
    r = subprocess.run(["ffprobe", "-v", "error", *(["-count_frames"] if count else []), "-select_streams", "v:0",
                        "-show_entries", f"stream={entry}", "-of", "default=nw=1:nk=1", str(path)], stdout=subprocess.PIPE, text=True)
    return r.stdout.strip()


def export_bt709(src, dst, audio=()):
    """yuv420p, bt709, tv range. Scale from full range only when the render says it is full range; scaling a tv-range
    render again lifts the blacks and dims the whites. The render is read with the BT.709 matrix, so it must be
    encoded BT.709 (remotion.config.ts and --color-space=bt709). Remotion's v4 default is BT.601, untagged."""
    matrix = probe(src, "color_space")
    if matrix != "bt709":
        raise ValueError(f"the render's matrix is {matrix or 'untagged'}, not bt709; exporting it as bt709 would shift every colour")
    rng = "full" if probe(src, "color_range") in ("pc", "jpeg", "full") else "tv"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-vf",
                    f"scale=in_range={rng}:in_color_matrix=bt709:out_range=tv:out_color_matrix=bt709,format=yuv420p,"
                    "setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709",
                    "-c:v", "libx264", "-crf", "18", "-preset", "medium", *BT709, *audio, "-movflags", "+faststart", str(dst)], check=True)


def delivery_faults(path, frames, width, height):
    want = {"codec_name": "h264", "pix_fmt": "yuv420p", "color_space": "bt709", "color_transfer": "bt709",
            "color_primaries": "bt709", "color_range": "tv", "nb_read_frames": str(frames), "width": str(width), "height": str(height)}
    got = {k: probe(path, k, count=k == "nb_read_frames") for k in want}
    return [f"{k} is {got[k]}, want {v}" for k, v in want.items() if got[k] != v]


def loudnorm(src, lufs, tp):
    target = f"loudnorm=I={lufs}:TP={tp}:LRA=11"
    err = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(src), "-vn", "-af", f"{target}:print_format=json", "-f", "null", "-"],
                         stderr=subprocess.PIPE, text=True, errors="replace", check=True).stderr
    m = json.loads(err[err.rindex("{"):err.rindex("}") + 1])
    return (f"{target}:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:"
            f"measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true,aresample=48000")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("render")
    ap.add_argument("final")
    ap.add_argument("--lufs", type=float, default=-14.0)
    ap.add_argument("--tp", type=float, default=-2.5)
    a = ap.parse_args()
    try:
        export_bt709(a.render, a.final, ["-af", loudnorm(a.render, a.lufs, a.tp), "-c:a", "aac", "-b:a", "192k"])
    except (ValueError, subprocess.CalledProcessError) as e:
        sys.exit(f"error: {e}")
    kit = Path(__file__).resolve().parent / "soundkit" / "soundkit.py"
    sys.exit(subprocess.run([vp_platform.PYTHON, str(kit), "audit", a.final, "--target", str(a.lufs)]).returncode)


if __name__ == "__main__":
    main()
