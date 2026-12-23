#!/usr/bin/env python3
"""prep_vertical.py <autocut workdir> <project dir>

Turns autocut's 16:9 clean.mp4 into this project's vertical source and inputs:
  track the 16:9 cut, crop 9:16 around the median head x, detect cuts, track the
  vertical file, caption words from the verbatim pass (numerals as digits).
After this: write plan.json (see plan_common.py), then render_and_qa.py.
"""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _vp import ROOT, vp_platform  # noqa: E402


def last_line(cmd):
    """Run, show errors as they come, print the last line of the output."""
    out = subprocess.run([str(c) for c in cmd], stdout=subprocess.PIPE, text=True)
    lines = out.stdout.strip().splitlines()
    if lines:
        print(lines[-1], flush=True)
    if out.returncode != 0:
        sys.exit(out.returncode)


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    work, project = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve()
    py = os.path.abspath(vp_platform.project_python(project))
    os.chdir(project)
    clean, public, model = work / "clean.mp4", Path("remotion/public"), "scripts/blaze_face_short_range.tflite"
    if not clean.is_file():
        sys.exit(f"no clean.mp4 in {work} (run autocut --render first)")
    last_line([py, "scripts/track_head.py", clean, "--model", model, "--out", work / "track16.json"])
    subprocess.run([py, "scripts/crop_vertical.py", str(clean), "--track", str(work / "track16.json"),
                    "-o", str(public / "raw.mp4")], check=True)
    last_line([py, "scripts/detect_cuts.py", public / "raw.mp4", "--out", public / "cuts.json"])
    last_line([py, "scripts/track_head.py", public / "raw.mp4", "--model", model, "--out", public / "track.json",
               "--cuts", public / "cuts.json"])
    if (work / "verbatim.json").is_file():
        subprocess.run([vp_platform.PYTHON, str(ROOT / "scripts" / "autocut" / "verbatim_cut_words.py"), str(work),
                        "-o", str(public / "words.json")], check=True)
    else:
        shutil.copy(work / "captions.json", public / "words.json")
        print(f"no verbatim pass in {work}, caption words come from the main transcript (check them in Portuguese)")
    shutil.copy(public / "track.json", public / "vert_track.json")
    track = json.loads((public / "track.json").read_text())
    cuts = json.loads((public / "cuts.json").read_text())
    print("vertical source ready | detectionRate", track["detectionRate"], "| cuts:", cuts.get("cuts"))


if __name__ == "__main__":
    main()
