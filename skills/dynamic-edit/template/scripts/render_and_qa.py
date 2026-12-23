#!/usr/bin/env python3
"""render_and_qa.py <project dir> [out name]: matte the plan's roto range, render, write QA sheets.

KEEP_MATTE=1 reuses an existing matte folder when the windows did not change (a plan
tweak to sizes or a scene must not cost the matte again).
REMOTION_CONCURRENCY=N overrides how many browser tabs render at once.
"""
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _vp import ROOT, vp_config, vp_platform  # noqa: E402

VIDEO = "remotion/public/raw.mp4"
CUT = Path("remotion/public/cut")


def matte_python(project):
    if vp_platform.IS_WINDOWS and not vp_platform.venv_python(project / ".venv").exists():
        py = vp_platform.venv_python(vp_config.venvs_dir() / "venvs" / "matte")
        if not py.exists():
            sys.exit("error: this plan puts something BEHIND the person (roto events), and person matting is not "
                     "installed. Either remove the roto and bigWord events from remotion/plan.json, or run "
                     "install-windows.cmd -WithMatting (GPL-3.0 code, CPU only and slow). Nothing was rendered.")
        return str(py)
    return os.path.abspath(vp_platform.project_python(project))


def matte(project, rotos):
    """Every roto window gets its matte (RVM; --engine u2net is the old CPU path); frame numbers are absolute so
    they share one folder. --cuts resets RVM's recurrent state at each shot change."""
    if os.environ.get("KEEP_MATTE", "0") == "1" and CUT.is_dir():
        print(f"matte kept ({len(list(CUT.iterdir()))} frames)")
        return
    py = matte_python(project) if rotos else None
    shutil.rmtree(CUT, ignore_errors=True)
    cuts = ["--cuts", "remotion/public/cuts.json"] if Path("remotion/public/cuts.json").is_file() else []
    for e in rotos:
        r = subprocess.run([py, "scripts/matte_frames.py", VIDEO, "--out", str(CUT), "--from-frame", str(e["from"]),
                            "--to-frame", str(e["to"]), "--track", "remotion/public/track.json", *cuts],
                           stdout=subprocess.PIPE, text=True)
        print((r.stdout.strip().splitlines() or [""])[-1], flush=True)
        if r.returncode != 0:
            sys.exit(r.returncode)


def render(args):
    """Run remotion in remotion/, print its last meaningful line, stop with the tail of its log on failure."""
    r = subprocess.run([*vp_platform.remotion_cmd(Path("remotion").resolve()), "render", "src/index.ts",
                        "Edit", *args, "--codec=h264", "--color-space=bt709",
                        f"--concurrency={vp_platform.render_concurrency()}"],
                       cwd="remotion", stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
    lines = r.stdout.splitlines()
    print(*[line for line in lines if re.search("Encoded|Error", line)][-1:], flush=True)
    if r.returncode != 0:
        sys.exit("render failed:\n" + "\n".join(lines[-30:]))


def sheet(pattern, glob, cols, out):
    """Contact sheet: ImageMagick when it is there, else ffmpeg's tile filter."""
    files = sorted(str(p) for p in Path("qa_frames").glob(glob))
    if not files:
        return
    if shutil.which("magick"):
        subprocess.run(["magick", "montage", *files, "-tile", f"{cols}x", "-geometry", "+2+2", "-background", "#111", out],
                       stderr=subprocess.DEVNULL)
    else:
        rows = -(-len(files) // cols)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"qa_frames/{pattern}", "-vf",
                        f"tile={cols}x{rows}:padding=4:color=0x111111", "-frames:v", "1", "-update", "1", out])


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    project = Path(sys.argv[1]).resolve()
    name = sys.argv[2] if len(sys.argv) > 2 else f"{project.name}-v1"
    os.chdir(project)
    events = json.loads(Path("remotion/plan.json").read_text())["events"]
    matte(project, [e for e in events if e["type"] == "roto"])

    Path("renders").mkdir(exist_ok=True)
    out = f"renders/{name}.mp4"
    render([f"../{out}"])
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=nb_frames",
                        "-show_entries", "format=duration", "-of", "csv=p=0", out], stdout=subprocess.PIPE, text=True, check=True)
    print(" ".join(r.stdout.split()))

    qa = Path("qa_frames")
    qa.mkdir(exist_ok=True)
    for f in qa.glob("*.png"):
        f.unlink()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", out, "-vf", "fps=1,scale=150:-1", "qa_frames/s_%03d.png"], check=True)
    sheet("s_%03d.png", "s_*.png", 17, "qa_frames/sweep-1fps.png")
    hero = next((e["at"] for e in events if e["type"] == "bigWord"), None)
    if hero is not None:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(max(0, (hero - 15) / 30)), "-t", "3.2", "-i", out,
                        "-vf", "fps=5,scale=200:-1", "qa_frames/h_%02d.png"], check=True)
        sheet("h_%02d.png", "h_*.png", 8, "qa_frames/hero.png")
    # Freeze check. This is talking-head footage so a high still% is expected (he's never
    # truly still): FAIL on the still%/longest-hold line alone is not the signal. The hold
    # list points at frozen roto mattes, stuck overlays or a punch that parked. Never
    # aborts the render.
    r = subprocess.run([vp_platform.PYTHON, str(ROOT / "scripts" / "qa" / "dead_frames.py"), out,
                        "--json", "qa_frames/dead_frames.json"])
    if r.returncode != 0:
        print("dead_frames: FAIL above is a WARNING on talking-head footage -- read the hold list, not the FAIL line")
    print(f"rendered {out}; look at qa_frames/sweep-1fps.png, qa_frames/hero.png and qa_frames/dead_frames.json "
          "before showing the result")


if __name__ == "__main__":
    main()
