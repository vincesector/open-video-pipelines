#!/usr/bin/env python3
"""Second half of the Windows installer. install-windows.ps1 checks the PC, asks, fetches uv and Python, then runs this.

Every finished step leaves a stamp (<data>/tools/<id>/.sha256 or <data>/done/<id>), so a run that was interrupted
continues where it stopped, and a run with nothing to do takes seconds."""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "scripts" / "lib"))
import vp_platform  # noqa: E402

COMPONENTS = json.loads((REPO / "scripts" / "windows" / "components.json").read_text(encoding="utf-8"))
SKILLS = ("autocut", "dynamic-edit", "video-editor", "raw-edit", "frame-by-frame-animation", "critic-loop")
LIGHT_NODE = ("skills/dynamic-edit/template/remotion",)
UA = "open-video-pipelines-installer"


class StepFailed(Exception):
    pass


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def wanted_stamp(step, repo=REPO):
    files = step.get("files")
    return " ".join(sha256(Path(repo) / f) for f in files) if files else "ok"


def stamp(path):
    return path.read_text(encoding="ascii").strip() if path.is_file() else ""


def run(cmd, **kw):
    r = subprocess.run([str(c) for c in cmd], **kw)
    if r.returncode != 0:
        raise StepFailed(f"this command failed (exit {r.returncode}): " + " ".join(str(c) for c in cmd[:4]) + " ...")


# ---------------------------------------------------------------- downloads

def download(url, dest, digest):
    part = dest.with_suffix(".part")
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60) as r, open(part, "wb") as f:
            shutil.copyfileobj(r, f, 1 << 20)
    except OSError as e:
        raise StepFailed(f"download failed ({e}): {url}. Check the internet connection and run the installer again.") from e
    got = sha256(part)
    if got != digest:
        part.unlink()
        raise StepFailed(f"{url} is not the expected file (sha256 {got}). It was deleted, nothing was run from it.")
    part.replace(dest)


def unzip(archive, dest, strip):
    """Extract without the first `strip` folders of each path. Entries that would land outside dest are refused."""
    dest = Path(dest).resolve()
    with zipfile.ZipFile(archive) as z:
        for m in z.infolist():
            parts = Path(m.filename).parts[strip:]
            if not parts or m.is_dir():
                continue
            out = dest.joinpath(*parts).resolve()
            if dest not in out.parents:
                raise StepFailed(f"unexpected path in {archive.name}: {m.filename}")
            out.parent.mkdir(parents=True, exist_ok=True)
            with z.open(m) as src, open(out, "wb") as f:
                shutil.copyfileobj(src, f, 1 << 20)


def install_tool(tool, data):
    home = data / "tools" / tool["id"]
    archive = data / "tools" / f"{tool['id']}.zip"
    download(tool["url"], archive, tool["sha256"])
    fresh = home.with_name(f"{tool['id']}.new")
    shutil.rmtree(fresh, ignore_errors=True)
    unzip(archive, fresh, tool["strip"])
    if not (fresh / tool["exe"]).is_file():
        raise StepFailed(f"{tool['exe']} is missing from the {tool['id']} archive")
    shutil.rmtree(home, ignore_errors=True)
    fresh.replace(home)
    archive.unlink()
    (home / ".sha256").write_text(tool["sha256"], encoding="ascii")


# ---------------------------------------------------------------- steps

def step_base(data):
    run(["uv", "pip", "install", "--python", sys.executable, "-r", REPO / "requirements" / "windows.txt"])


def step_sync(data):
    shutil.rmtree(data / "venvs" / "sync", ignore_errors=True)
    run([sys.executable, REPO / "scripts" / "obs-edit" / "detect_sync_mouth.py", "--setup"])


def _whisperx(code, *args):
    # the same environment autocut and align_words.py start, so this fills the cache they use
    run(["uv", "run", "--python", "3.11", "--with", "whisperx==3.8.6", vp_platform.UV_PYTHON, "-c", code, *args], cwd=REPO)


def step_speech(data):
    import whisper_backend
    run([*whisper_backend.uv_python("cpu"), "-c", "import faster_whisper; print('faster-whisper', faster_whisper.__version__)"])
    _whisperx("import whisperx, torch; print('WhisperX ready, torch', torch.__version__)")


def step_whisper(size):
    def go(data):
        import whisper_backend
        run([*whisper_backend.uv_python("cpu"), "-c",
             "import sys; from faster_whisper import download_model; print(download_model(sys.argv[1]))", size])
    return go


def step_align(lang):
    def go(data):
        _whisperx("import sys, whisperx; whisperx.load_align_model(language_code=sys.argv[1], device='cpu'); print('ready')", lang)
    return go


def step_node(dirs):
    def go(data):
        pnpm = vp_platform.pnpm_cmd()
        if pnpm is None:
            raise StepFailed("pnpm is not available through Node.js")
        for d in dirs:
            print(f"install  {Path(d).as_posix()}", flush=True)
            # pnpm refuses unapproved build scripts (esbuild); the project's own file decides when there is one
            ws = REPO / d / "pnpm-workspace.yaml"
            made = not ws.exists()
            if made:
                ws.write_text("allowBuilds:\n  esbuild: true\n", encoding="utf-8")
            try:
                run([*pnpm, "install"], cwd=REPO / d)
            finally:
                if made:
                    ws.unlink()
        # every project would download its own copy of the renderer's browser; this one is shared (VP_BROWSER)
        shell = data / "tools" / "chrome-headless-shell"
        if not shell.is_dir():
            template = REPO / LIGHT_NODE[0]
            print("fetch    headless browser for the renderer", flush=True)
            run([*vp_platform.remotion_cmd(template), "browser", "ensure"], cwd=template)
            shutil.move(template / "node_modules" / ".remotion" / "chrome-headless-shell", shell)
    return go


def full_node_dirs():
    pats = ("skills/*/template/remotion", "skills/*/templates/remotion", "engines/*", "tools/edvid")
    return [d.relative_to(REPO) for p in pats for d in sorted(REPO.glob(p)) if (d / "package.json").is_file()]


def step_matting(data):
    import re
    src = (REPO / "scripts" / "matte" / "rvm_matte.py").read_text(encoding="utf-8")
    commit = re.search(r'^RVM_COMMIT = "([0-9a-f]{40})"', src, re.M).group(1)
    git = shutil.which("git")
    if not git:
        raise StepFailed("Git is needed to fetch Robust Video Matting: https://git-scm.com/download/win")
    home = data / "rvm" / "RobustVideoMatting"
    if not (home / ".git").is_dir():
        home.parent.mkdir(parents=True, exist_ok=True)
        run([git, "clone", "--quiet", "--no-checkout", "https://github.com/PeterL1n/RobustVideoMatting", home])
    run([git, "-C", home, "checkout", "--quiet", commit])
    venv = data / "venvs" / "matte"
    if not vp_platform.venv_python(venv).exists():
        run(["uv", "venv", "--quiet", "--python", "3.11", venv])
    run(["uv", "pip", "install", "--python", vp_platform.venv_python(venv), "-r", REPO / "requirements" / "matte.txt"])


def step_gpu(data):
    import whisper_backend
    run([*whisper_backend.uv_python("cuda"), "-c", "import ctranslate2; print('NVIDIA cards found:', ctranslate2.get_cuda_device_count())"])


def step_crisper(data):
    run(["uv", "run", "--python", "3.11", "--with", "crisperwhisper[transformers]==2.1.0", "--with", "transformers<5", "--with",
         "ctranslate2==4.9.0", vp_platform.UV_PYTHON, "-c",
         "from huggingface_hub import snapshot_download; print(snapshot_download('nyralabs/CrisperWhisper2.0_turbo'))"], cwd=REPO)
    (data / ".with-crisper").touch()


STEPS = {
    "base": step_base, "sync": step_sync, "speech": step_speech,
    "whisper-small": step_whisper("small"), "whisper-large-v3-turbo": step_whisper("large-v3-turbo"),
    "align-pt": step_align("pt"), "align-en": step_align("en"),
    "node-light": step_node(LIGHT_NODE), "node-full": lambda data: step_node(full_node_dirs())(data),
    "matting": step_matting, "gpu": step_gpu, "crisper": step_crisper,
}


def chosen_steps(mode, language, skip_models=False, matting=False, device="cpu", crisper=False):
    """Must match section 3 of install-windows.ps1, which shows this list before asking."""
    steps = ["base", "sync", "speech"]
    if not skip_models:
        steps.append("whisper-small" if mode == "light" else "whisper-large-v3-turbo")
        steps += [f"align-{x}" for x in ("pt", "en") if language in (x, "both")]
    steps.append("node-light" if mode == "light" else "node-full")
    return steps + [s for s, on in (("matting", matting), ("gpu", device == "cuda"), ("crisper", crisper)) if on]


# ---------------------------------------------------------------- skills

def link_skill(src, target):
    """A directory junction: works like a symlink and needs no Developer Mode or administrator rights."""
    if os.path.lexists(target):
        if Path(target).resolve() == Path(src).resolve():
            return "ok"
        if not (os.path.isjunction(target) or os.path.islink(target)):
            return "skip"
        os.unlink(target) if os.path.islink(target) else os.rmdir(target)   # removes the link, not what it points at
    if vp_platform.IS_WINDOWS:
        import _winapi
        _winapi.CreateJunction(str(src), str(target))
    else:
        os.symlink(src, target)
    return "linked"


def link_skills(home):
    dest = Path(home) / ".claude" / "skills"
    dest.mkdir(parents=True, exist_ok=True)
    for name in SKILLS:
        got = link_skill(REPO / "skills" / name, dest / name)
        print(f"{got:<8} {name}" if got != "skip" else f"SKIP     {name}: a real folder exists at {dest / name}. Move it away and run this again.")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--mode", choices=["light", "full"], required=True)
    ap.add_argument("--language", choices=["pt", "en", "both"], required=True)
    ap.add_argument("--device", choices=["cpu", "cuda"], default="cpu")
    ap.add_argument("--skip-models", action="store_true")
    ap.add_argument("--matting", action="store_true")
    ap.add_argument("--crisper", action="store_true")
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    data = vp_platform.windows_data_dir()
    failed = []

    print("\n== Programs", flush=True)
    for tool in COMPONENTS["tools"]:
        done = stamp(data / "tools" / tool["id"] / ".sha256") == tool["sha256"]
        if not done and not a.check:
            print(f"fetch    {tool['label']}", flush=True)
            try:
                install_tool(tool, data)
                done = True
            except (StepFailed, OSError) as e:
                sys.exit(f"\nSTOPPED: {e}")   # nothing after this can work
        print(f"{'ok' if done else 'MISSING':<8} {tool['label']}", flush=True)
        if not done:
            failed.append(tool["label"])
    vp_platform.apply_env()   # the tools just unpacked go on this process's PATH

    # what the scripts read (vp_platform.install_info): written before the steps, so their downloads match it
    if not a.check:
        (data / "install.json").write_text(json.dumps({
            "mode": a.mode, "language": a.language, "device": a.device, "matting": a.matting,
            "whisper_model": "small" if a.mode == "light" else "large-v3-turbo"}, indent=2), encoding="utf-8")

    print("\n== Libraries and models", flush=True)
    (data / "done").mkdir(exist_ok=True)
    chosen = chosen_steps(a.mode, a.language, a.skip_models, a.matting, a.device, a.crisper)
    for step in (s for s in COMPONENTS["steps"] if s["id"] in chosen):
        mark, want = data / "done" / step["id"], wanted_stamp(step)
        if stamp(mark) != want:
            if a.check:
                print(f"MISSING  {step['label']}")
                failed.append(step["label"])
                continue
            print(f"\nbuild    {step['label']}", flush=True)
            try:
                STEPS[step["id"]](data)
            except (StepFailed, OSError) as e:
                print(f"FAILED   {step['label']}: {e}", flush=True)
                failed.append(step["label"])
                continue
            mark.write_text(want, encoding="ascii")
        print(f"ok       {step['label']}", flush=True)

    if not a.check:
        print("\n== Skills for Claude Code", flush=True)
        link_skills(Path.home())

    print()
    if failed:
        print(f"{len(failed)} item(s) missing: " + "; ".join(failed))
        print("Run install-windows.cmd again to continue from here. If it keeps failing: vp diagnostic")
        sys.exit(1)
    print("All good. Try it:  vp selftest")
    if a.mode == "light":
        print("Light install: smaller speech model (more mistakes to fix in captions), no graphics behind the person, "
              "no animation engines. Run install-windows.cmd -Full to change that.")


if __name__ == "__main__":
    main()
