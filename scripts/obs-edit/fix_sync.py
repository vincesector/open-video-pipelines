#!/usr/bin/env python3
"""Shift the audio of an already-recorded file relative to its video. Video is stream-copied (no quality loss),
only the audio is re-encoded.

    fix_sync.py in.mp4 <offset_seconds|auto> [out.mp4] [--sync-engine mouth|syncnet]

    auto: measure the offset first with the sync engine (default mouth = detect_sync_mouth.py, ~36 s per clip).
          syncnet = detect_sync.py, opt-in, needs ./install.sh --with-syncnet (macOS only).

    negative offset: the audio was LATE, so advance it by trimming its start.
    positive offset: the audio was EARLY, so delay it by padding its start.
                     A typical OBS take measures around +0.240 (audio early). Measure every file; the value drifts
                     between sessions.

Sanity check afterwards by watching a hard consonant or a clap in the output.
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "lib"))
import vp_platform  # noqa: E402


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("video")
    ap.add_argument("offset", help="seconds, e.g. -0.130, or auto")
    ap.add_argument("out", nargs="?")
    ap.add_argument("--sync-engine", choices=["mouth", "syncnet"], default="mouth")
    a = ap.parse_args()
    src, off = Path(a.video), a.offset
    out = a.out or str(src.with_name(f"{src.stem}.synced{src.suffix}"))
    if off == "auto":
        det = HERE / ("detect_sync_mouth.py" if a.sync_engine == "mouth" else "detect_sync.py")
        r = subprocess.run([vp_platform.PYTHON, str(det), str(src), "--json"], stdout=subprocess.PIPE, text=True)
        if r.returncode != 0:
            sys.exit(f"sync could not be measured ({a.sync_engine} engine); pass an offset instead")
        off = f"{json.loads(r.stdout)['median_offset_ms'] / 1000:.3f}"
        print(f"measured offset {off}s ({a.sync_engine} engine)", flush=True)
    if off.startswith("-"):
        af = f"atrim=start={off[1:]},asetpts=PTS-STARTPTS"
    else:
        ms = round(float(off) * 1000)
        af = f"adelay={ms}|{ms}"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-c:v", "copy", "-af", af,
                    "-c:a", "aac", "-b:a", "192k", out], check=True)
    print(f"wrote {out} (audio shifted by {off}s)")


if __name__ == "__main__":
    main()
