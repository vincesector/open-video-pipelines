#!/usr/bin/env python3
"""Write vp-diagnostic.txt: what this PC is, what is installed, and the last errors. Nothing is sent anywhere.

The file is built from a short list of facts, never by copying a log. From a log it takes only the exit code and
lines that are errors, and from those it removes folder names, file names outside the toolbox, quoted text,
user and computer names, addresses, e-mails and keys. What is left must be a word this toolbox's own code or a
common system message uses; any other word becomes "...". Read the file before you send it to anyone.

    vp diagnostic [output.txt]
"""
import functools
import getpass
import json
import os
import platform
import re
import shutil
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "scripts" / "lib"))
import vp_platform  # noqa: E402

FRAME = re.compile(r'^\s*File "(.+?)", line (\d+), in (\S+)')
ERROR = re.compile(r"^\s*(?:STOPPED|FAILED|FAIL|MISSING|fatal|error|npm ERR!|ERR_\w+|"
                   r"(?:[A-Za-z_][\w.]*\.)?[A-Z]\w*(?:Error|Exception|Exit|Interrupt|Failed|Expired))\b", re.I)
PATHS = re.compile(r"(?:[A-Za-z]:[\\/]|\\\\|~[\\/]|(?<![\w/])/(?=\w)).*")   # to the end of the line: names have spaces
MAX_ERRORS = 25
SYSTEM_WORDS = """dll load failed while importing specified module procedure could not be found access denied permission no such
file or directory connection timed out reset refused aborted ssl certificate verify hostname proxy memory allocate allocation disk
space left on device cuda cublas cudnn library loaded driver version illegal instruction overflow import name attribute object has
been used by another process the system cannot find path invalid argument codec decode encode byte position charmap expected got
winerror errno errno2 torch torchaudio torchcodec ctranslate2 onnxruntime mediapipe cv2 numpy scipy transformers whisperx
faster_whisper remotion chrome headless shell browser webgl esbuild pnpm corepack node nltk huggingface hub offline http https
server client status code response read write open close pipe broken fatal err unexpected missing required""".split()


@functools.cache
def vocabulary():
    words = set(SYSTEM_WORDS)
    for p in [*(REPO / "scripts").rglob("*.py"), *(REPO / "skills").glob("**/scripts/*.py"), REPO / "selftest.py"]:
        words.update(re.findall(r"[a-z_]\w+", p.read_text(encoding="utf-8").lower(), re.A))
    return words


def redact(line, names=()):
    """One error line with everything personal taken out. Order matters: quotes first, then paths, then names."""
    line = re.sub(r"\b\w+://\S+", "<url>", line)
    line = re.sub(r"\"[^\"]*\"|“[^”]*”|(?<!\w)'.*'(?!\w)|(?<!\w)'[^']*'", "<text>", line)
    line = PATHS.sub("<path>", line)
    line = re.sub(r"\S+@\S+", "<email>", line)
    line = re.sub(r"\S*\.(?:mp4|mov|mkv|webm|avi|wav|mp3|m4a|aac|png|jpe?g|srt|txt|md|json)\b.*", "<file>", line, flags=re.I)
    line = re.sub(r"\b(?:\d{1,3}\.){3}\d{1,3}\b", "<ip>", line)
    line = re.sub(r"\b(?=\w*\d)(?=\w*[A-Za-z])\w{20,}\b", "<id>", line)
    for n in names:
        if len(n) > 2:
            line = re.sub(re.escape(n), "<name>", line, flags=re.I)
    known = vocabulary()
    line = re.sub(r"[^\W\d]\w*", lambda m: m[0] if m[0].lower() in known or len(m[0]) == 1 or (m.start() and line[m.start() - 1] == "<")
                  else "...", line)
    return line.strip()[:200]


def toolbox_path(path):
    """A traceback path as repo or library name only."""
    p = path.replace("\\", "/")
    repo = str(REPO).replace("\\", "/")
    if p.lower().startswith(repo.lower() + "/"):
        return p[len(repo) + 1:]
    if "/site-packages/" in p:
        return "site-packages/" + p.split("/site-packages/")[-1]
    # a scaffolded project holds copies of the template's scripts under the user's own folder names
    name = p.rsplit("/", 1)[-1]
    return f"scripts/{name}" if (REPO / "skills/dynamic-edit/template/scripts" / name).is_file() else "<other file>"


def errors(text, names=()):
    out = []
    for line in text.splitlines():
        m = FRAME.match(line)
        if m:
            out.append(f"at {toolbox_path(m[1])}:{m[2]} in {m[3]}")
        elif ERROR.match(line):
            out.append(redact(line, names))
    return out[-MAX_ERRORS:]


def first_line(cmd):
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, errors="replace", timeout=60)
        return (r.stdout or r.stderr).strip().splitlines()[0][:120]
    except (OSError, IndexError, subprocess.TimeoutExpired):
        return "not found"


def machine(data):
    names = "unknown"
    if vp_platform.IS_WINDOWS:
        ps = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
        names = first_line([str(ps), "-NoProfile", "-Command", "(Get-CimInstance Win32_VideoController).Name -join '; '"])
    yield f"system: {platform.system()} {platform.release()} {platform.version()} {platform.machine()}"
    yield f"processor: {platform.processor()}, {os.cpu_count()} threads"
    yield f"memory: {vp_platform.ram_gb():.0f} GB, free disk: {shutil.disk_usage(data).free / 2**30:.0f} GB"
    yield f"graphics card: {names}"
    yield f"python: {platform.python_version()}, UTF-8 mode: {sys.flags.utf8_mode}"
    for tool, cmd in (("uv", ["uv", "--version"]), ("node", ["node", "--version"]), ("ffmpeg", ["ffmpeg", "-version"])):
        yield f"{tool}: {first_line(cmd)}"
    version = first_line(["git", "-C", str(REPO), "rev-parse", "--short", "HEAD"])
    yield f"toolbox version: {version if re.fullmatch(r'[0-9a-f]{7,40}', version) else 'downloaded as a zip'}"
    yield f"toolbox folder: {len(str(REPO))} characters, accents: {not str(REPO).isascii()}, spaces: {' ' in str(REPO)}, OneDrive: {'onedrive' in str(REPO).lower()}"
    yield f"programs folder: {len(str(data))} characters, accents: {not str(data).isascii()}, spaces: {' ' in str(data)}"


def installed(data):
    info = data / "install.json"
    yield "choices: " + (json.dumps(json.loads(info.read_text(encoding="utf-8"))) if info.is_file() else "installer never finished")
    done = data / "done"
    yield "finished steps: " + (", ".join(sorted(p.name for p in done.iterdir())) if done.is_dir() else "none")


def main():
    if sys.argv[1:2] in (["-h"], ["--help"]):
        sys.exit(print(__doc__))
    data = vp_platform.windows_data_dir()
    names = {getpass.getuser(), platform.node(), Path.home().name, *Path.home().name.split()}
    lines = ["open-video-pipelines diagnostic", "Read this before you send it. It should hold no names, folders or words from your videos.", "",
             "== PC", *machine(data if data.is_dir() else Path.home()), "", "== Installed", *installed(data), "", "== Last runs"]
    logs = sorted(p for p in (data / "logs").glob("*.log") if not p.stem.endswith("-diagnostic"))[-8:] if (data / "logs").is_dir() else []
    for log in logs:
        text = log.read_text(encoding="utf-8", errors="replace")
        code = re.findall(r"\[exit code (-?\d+)\]", text)
        lines.append(f"{log.stem}: exit code {code[-1] if code else 'none, it was interrupted'}")
        if not code or code[-1] != "0":
            lines += [f"    {x}" for x in errors(text, names)]
    if not logs:
        lines.append("none")
    out = Path(sys.argv[1] if len(sys.argv) > 1 else REPO / "vp-diagnostic.txt")
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote {out}\nNothing was sent. Open it, read it, then send it yourself if you agree with what is in it.")


if __name__ == "__main__":
    main()
