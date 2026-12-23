#!/usr/bin/env python3
"""The whole pipeline on a short recording: autocut plan and render, vertical project, captions, punch-ins, sound
effects, final audio, QA. Runs on Windows and macOS, CPU only on Windows.

    python tests/e2e.py [--sample pt|face] [--out DIR] [--work DIR] [--keep]

pt    tests/media/fala_pt.m4a (Portuguese synthetic voice, two false starts, long pauses) over a generated picture.
      No face in it, so the sync check is off and the head track is made up.
face  30 s of the public-domain demo clip (English, 69 MB download): lip-sync check and head tracking run for real.

The work folder has spaces, accents and an apostrophe in its name on purpose.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "scripts" / "lib"))
sys.path.insert(0, str(REPO / "scripts" / "audio"))
import vp_platform  # noqa: E402
from export_final import delivery_faults, probe  # noqa: E402

PY = vp_platform.PYTHON
FPS = 30
T0 = time.time()
FAULTS = []


def step(text):
    print(f"\n[{time.time() - T0:4.0f}s] == {text}", flush=True)


def check(ok, text):
    print(f"  {'ok  ' if ok else 'FAIL'} {text}", flush=True)
    if not ok:
        FAULTS.append(text)


def run(*cmd, **kw):
    r = subprocess.run([str(c) for c in cmd], **kw)
    if r.returncode != 0:
        sys.exit(f"FAIL: {Path(str(cmd[1])).name if len(cmd) > 1 else cmd[0]} stopped with exit code {r.returncode}")


def duration(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], stdout=subprocess.PIPE, text=True, check=True)
    return float(r.stdout)


def plain(text):
    return " ".join(re.sub(r"[^\w\s]", " ", text.lower()).split())


def make_recording(sample, raw):
    if sample == "pt":
        run("ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"gradients=s=1920x1080:r={FPS}:c0=0x1d3557:c1=0x457b9d:speed=0.02",
            "-i", REPO / "tests" / "media" / "fala_pt.m4a", "-shortest", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
            "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", raw)
    else:
        run(PY, REPO / "demo" / "fetch_sample.py")
        run("ffmpeg", "-v", "error", "-y", "-i", REPO / "demo" / "work" / "sample.mp4", "-t", "30", "-c:v", "libx264", "-preset", "veryfast",
            "-crf", "16", "-c:a", "copy", raw)


def vertical_inputs(sample, cut, project):
    """9:16 source, shot cuts, head track and caption words."""
    public = project / "remotion" / "public"
    if sample == "face":
        run(PY, project / "scripts" / "prep_vertical.py", cut, project)
        track = json.loads((public / "track.json").read_text(encoding="utf-8"))
        check(track["detectionRate"] >= 0.9, f"head found in {track['detectionRate']:.0%} of the frames")
        return
    run("ffmpeg", "-v", "error", "-y", "-i", cut / "clean.mp4", "-vf", "crop=608:1080,scale=1080:1920", "-c:v", "libx264", "-preset", "veryfast",
        "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "copy", public / "raw.mp4")
    run(PY, project / "scripts" / "detect_cuts.py", public / "raw.mp4", "--out", public / "cuts.json", stdout=subprocess.DEVNULL)
    n = int(probe(public / "raw.mp4", "nb_frames"))
    head = {"cx": 0.5, "cy": 0.32, "top": 0.2, "w": 0.4, "h": 0.23}
    for name in ("track.json", "vert_track.json"):
        (public / name).write_text(json.dumps({"fps": FPS, "width": 1080, "height": 1920, "frames": n, "detectionRate": 1, "meanConfidence": 1,
                                               "cuts": [], "track": [{"frame": i, **head} for i in range(n)]}), encoding="utf-8")
    run(PY, REPO / "scripts" / "autocut" / "verbatim_cut_words.py", cut, "-o", public / "words.json")


def write_plan(project):
    """Two punch-ins on spoken words with a sound on each, captions over the whole video."""
    public = project / "remotion" / "public"
    words = json.loads((public / "words.json").read_text(encoding="utf-8"))
    n = int(probe(public / "raw.mp4", "nb_frames"))
    lands = [round(words[len(words) * k // 10]["startMs"] / 1000 * FPS) for k in (2, 7)]
    plan = {"source": "raw.mp4", "fps": FPS, "width": 1080, "height": 1920, "durationInFrames": n, "zoomHeadroom": 1.0, "cuts": [],
            "captions": {"pairing": "brand", "trackedUntil": 0, "position": 0.79},
            "events": [{"type": "punch", "at": at, "hold": 45, "preset": "hard", "reason": "test"} for at in lands]}
    for name in ("plan.json", "plan_vertical.json"):
        (project / "remotion" / name).write_text(json.dumps(plan, indent=2), encoding="utf-8")
    run(PY, project / "scripts" / "build_cues.py", public / "words.json", "--fps", FPS, "-o", public / "captions.json")
    shutil.copy(public / "captions.json", public / "vert_captions.json")
    (project / "sfx_map.json").write_text('{"anims": {}}', encoding="utf-8")
    run(PY, project / "scripts" / "add_sfx.py", project, project / "sfx_map.json", project / "anims")
    return words, n


def grey(path, t, band):
    y0, y1 = band
    r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", str(path), "-frames:v", "1", "-vf", f"crop=iw:{y1 - y0}:0:{y0},format=gray",
                        "-f", "rawvideo", "-"], stdout=subprocess.PIPE, check=True)
    return r.stdout


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--sample", choices=["pt", "face"], default="pt")
    ap.add_argument("--out", default=str(REPO / "selftest-out"))
    ap.add_argument("--work")
    ap.add_argument("--keep", action="store_true", help="keep the work folder")
    a = ap.parse_args()
    out = Path(a.out).resolve() / a.sample
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    base = Path(a.work).resolve() if a.work else Path(tempfile.mkdtemp(prefix="vp-e2e."))
    work = base / "Edição d'água de João"
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    try:
        test(a.sample, work, out)
    finally:
        for f in ("plan.md", "qa.md", "transcript.json", "verbatim.json", "plan.json", "info.json"):
            if (work / "gravação_autocut" / f).is_file():
                shutil.copy(work / "gravação_autocut" / f, out / f"cut-{f}")
        if not a.keep:
            shutil.rmtree(work, ignore_errors=True)
    print(f"\n[{time.time() - T0:4.0f}s] results in {out}")
    if FAULTS:
        sys.exit("FAIL:\n" + "\n".join(f"  - {f}" for f in FAULTS))
    print("PASS")


def test(sample, work, out):
    raw = work / "gravação.mp4"
    cut = work / "gravação_autocut"
    autocut = REPO / "scripts" / "autocut" / "autocut.py"

    step("sample recording")
    make_recording(sample, raw)
    print(f"  {duration(raw):.1f} s")

    step("autocut: plan")
    run(PY, autocut, raw, *(["--no-sync"] if sample == "pt" else []))
    info = json.loads((cut / "info.json").read_text(encoding="utf-8"))
    want = "pt" if sample == "pt" else "en"
    check((info["asr"]["detected_lang"] or "")[:2] == want, f"language found by itself: {info['asr']['detected_lang']}, engine {info['asr']['engine']}")
    if sample == "face":
        check(info["sync"]["mode"] == "detected" and abs(info["sync"]["offset"]) < 0.12, f"lip-sync measured: {info['sync']['offset']:+.3f} s ({info['sync']['mode']})")

    step("autocut: render")
    run(PY, autocut, raw, "--render")
    clean = cut / "clean.mp4"
    saved = duration(raw) - duration(clean)
    check(saved > (6 if sample == "pt" else -0.6), f"clean cut is {duration(clean):.1f} s, {saved:.1f} s shorter")
    frames, seconds = int(probe(clean, "nb_read_frames", count=True)), duration(clean)
    check(abs(frames / seconds - FPS) < 0.2, f"constant {FPS} fps ({frames} frames, {seconds:.2f} s)")
    shutil.copy(clean, out / "1-clean-cut.mp4")

    step("dynamic edit: project, vertical source, plan, captions, sound effects")
    project = work / "vídeo final"
    run(PY, REPO / "skills" / "dynamic-edit" / "scripts" / "scaffold.py", project)
    if not vp_platform.IS_WINDOWS:   # on Windows the scripts use the installed environment
        (project / ".venv").symlink_to(sys.prefix)
    vertical_inputs(sample, cut, project)
    words, n = write_plan(project)
    said = plain(" ".join(w["text"] for w in words))
    print(f"  captions: {said}")
    if sample == "pt":
        for w in ("água", "tambor", "calha", "cisterna", "mosquito"):
            check(w in said, f"caption words have {w!r}")
        check(said.count("segundo é ligar") == 1, "the false start 'O segundo é ligar a calha' was cut")
    run(*vp_platform.pnpm_cmd(), "install", "--silent", cwd=project / "remotion")

    step("dynamic edit: render and QA sheet")
    run(PY, project / "scripts" / "render_and_qa.py", project, "teste")
    render = project / "renders" / "teste.mp4"
    check(probe(render, "nb_frames") == str(n), f"render has all {n} frames")
    word = max(words, key=lambda w: w["endMs"] - w["startMs"])
    t, band = (word["startMs"] + word["endMs"]) / 2000, (1380, 1660)
    a, b = grey(render, t, band), grey(project / "remotion" / "public" / "raw.mp4", t, band)
    changed = sum(abs(x - y) > 60 for x, y in zip(a, b)) / len(b)
    check(changed > 0.01, f"caption is on screen at {t:.2f} s ({changed:.1%} of its band differs from the source)")

    step("final audio and delivery format")
    final = out / "2-captioned-final.mp4"
    r = subprocess.run([PY, str(REPO / "scripts" / "audio" / "export_final.py"), str(render), str(final)])
    check(r.returncode == 0, "sound audit: loudness, true peak, clicks")
    faults = delivery_faults(final, n, 1080, 1920)
    check(not faults, "delivery format" + (": " + "; ".join(faults) if faults else " h264, yuv420p, bt709, 1080x1920"))
    shutil.copy(project / "qa_frames" / "sweep-1fps.png", out / "3-one-frame-per-second.png")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.3f}", "-i", str(final), "-frames:v", "1", str(out / "4-caption.png")])


if __name__ == "__main__":
    os.environ.setdefault("VIDEO_PIPELINES", str(REPO))
    main()
