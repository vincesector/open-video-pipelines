#!/usr/bin/env python3
"""Render a 5 s house-look composition end to end and check the delivery format.

No ML models, no network except Google Fonts on the first render. Output stills: selftest-out/
SELFTEST_OUT=DIR writes elsewhere, KEEP=1 keeps the scratch project. The full pipeline test, with speech
recognition, is tests/e2e.py.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parent
sys.path.insert(0, str(REPO / "scripts" / "lib"))
sys.path.insert(0, str(REPO / "scripts" / "audio"))
import vp_platform  # noqa: E402
from export_final import delivery_faults, export_bt709  # noqa: E402


def die(msg):
    print(f"FAIL: {msg}")
    sys.exit(1)


def logged(cmd, log, cwd, what, tail):
    with open(log, "w", encoding="utf-8") as f:
        r = subprocess.run(cmd, cwd=cwd, stdout=f, stderr=subprocess.STDOUT)
    if r.returncode != 0:
        print("\n".join(Path(log).read_text(encoding="utf-8", errors="replace").splitlines()[-tail:]))
        die(f"{what} failed")


def install_node(remotion_dir, log):
    pnpm = vp_platform.pnpm_cmd() or die("pnpm not found (install pnpm or enable corepack)")
    # pnpm 10+ refuses to finish an install with unapproved build scripts (esbuild); approve it up front.
    ws = Path(remotion_dir) / "pnpm-workspace.yaml"
    if not ws.is_file():
        ws.write_text("allowBuilds:\n  esbuild: true\n")
    logged([*pnpm, "install", "--silent"], log, remotion_dir, "pnpm install", 20)


def main():
    out = Path(os.environ.get("SELFTEST_OUT") or REPO / "selftest-out").resolve()
    for tool in ("node", "ffmpeg", "ffprobe"):
        shutil.which(tool) or die(f"{tool} not found")
    work = Path(tempfile.mkdtemp(prefix="vp-selftest."))
    try:
        shutil.rmtree(out, ignore_errors=True)
        out.mkdir(parents=True)
        remotion = work / "project" / "remotion"

        # Scaffold with the merged config. VIDEO_PIPELINES_CONFIG is respected, so
        # `VIDEO_PIPELINES_CONFIG=/path/empty.json ./selftest.sh` tests the house default.
        print("[1/4] scaffold", flush=True)
        logged([vp_platform.PYTHON, str(REPO / "skills/dynamic-edit/scripts/scaffold.py"), str(work / "project")],
               work / "scaffold.log", REPO, "scaffold", 40)
        print("[2/4] install", flush=True)
        install_node(remotion, work / "install.log")
        print("[3/4] render", flush=True)
        logged([*vp_platform.pnpm_exec(remotion), "render", "src/selftest/index.ts", "Selftest", str(work / "raw.mp4"),
                "--codec=h264", "--crf=18", "--color-space=bt709",
                f"--concurrency={vp_platform.render_concurrency() if vp_platform.IS_WINDOWS else 4}"],
               work / "render.log", remotion, "remotion render", 30)

        print("[4/4] export and check", flush=True)
        final = out / "selftest.mp4"
        try:
            export_bt709(work / "raw.mp4", final)
        except (ValueError, subprocess.CalledProcessError) as e:
            die(e)
        fails = delivery_faults(final, 150, 1920, 1080)
        # Colour gate: the end card's accent (the "End frame" text, and the mark's accent when a kit has one), decoded
        # as a player does, against colors.accent. A matrix mismatch anywhere in the chain lands 4 to 7 dE00 off.
        accent = json.loads((remotion / "brand.json").read_text())["colors"]["accent"]
        if subprocess.run([vp_platform.PYTHON, str(REPO / "scripts/qa/accent_drift.py"), str(final), "--accent", accent,
                           "--max", "2"]).returncode != 0:
            fails.append(f"the delivered accent drifts more than dE00 2 from {accent}")
        for t in ("0", "2.2", "4.5"):
            if subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", t, "-i", str(final), "-frames:v", "1",
                               str(out / f"still_{t}s.png")]).returncode != 0:
                fails.append(f"could not grab still at {t}s")
    finally:
        if not os.environ.get("KEEP"):
            shutil.rmtree(work, ignore_errors=True)
    if fails:
        print("FAIL:", *[f"  - {f}" for f in fails], sep="\n")
        sys.exit(1)
    print(f"PASS: selftest.mp4 and 3 stills in {out}")


if __name__ == "__main__":
    main()
