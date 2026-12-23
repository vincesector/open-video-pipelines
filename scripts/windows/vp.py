#!/usr/bin/env python3
"""vp: run the toolbox on Windows. Start it as  .\\vp <command>  in the toolbox folder.

  .\\vp autocut VIDEO [options]      raw recording to clean cut (plan first, then again with --render)
  .\\vp scaffold NAME [VIDEO]        new dynamic-edit project
  .\\vp python SCRIPT [options]      any script of the toolbox or of a project
  .\\vp export IN.mp4 OUT.mp4        final file: loudness and colour tags for social platforms
  .\\vp pnpm ARGS                    pnpm in the current folder (inside a project's remotion folder: install)
  .\\vp uv | ffmpeg | ffprobe ARGS   the toolbox's own copy of these programs
  .\\vp selftest                     render a 5 s clip and check it (a few minutes the first time)
  .\\vp fulltest                     recording to captioned video on the included Portuguese sample
  .\\vp diagnostic                   write a text file about this PC and the last errors, with personal data removed
"""
import re
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "scripts" / "lib"))
import vp_platform  # noqa: E402

SCRIPTS = {
    "autocut": "scripts/autocut/autocut.py", "scaffold": "skills/dynamic-edit/scripts/scaffold.py",
    "export": "scripts/audio/export_final.py", "selftest": "selftest.py", "fulltest": "tests/e2e.py",
    "diagnostic": "scripts/windows/diagnostic.py",
}
KEEP_LOGS = 20


def command(args):
    """The program to start for `vp <args>`, or None for the help text."""
    name, rest = args[0], args[1:]
    if name == "python" and rest:
        return [sys.executable, *rest]
    if name in SCRIPTS:
        return [sys.executable, str(REPO / SCRIPTS[name]), *rest]
    if name == "pnpm":
        return [*(vp_platform.pnpm_cmd() or sys.exit("pnpm not found. Run install-windows.cmd again.")), *rest]
    if name in ("uv", "ffmpeg", "ffprobe"):
        return [shutil.which(name) or sys.exit(f"{name} not found. Run install-windows.cmd again."), *rest]
    return None


def tee(src, dst, log):
    while chunk := src.read1(8192):
        dst.buffer.write(chunk)
        dst.buffer.flush()
        log.write(chunk)
        log.flush()


def main():
    cmd = command(sys.argv[1:]) if len(sys.argv) > 1 else None
    if cmd is None:
        print(__doc__)
        sys.exit(0 if len(sys.argv) == 1 or sys.argv[1] in ("help", "-h", "--help") else 2)
    logs = vp_platform.windows_data_dir() / "logs"
    logs.mkdir(parents=True, exist_ok=True)
    for old in sorted(logs.glob("*.log"))[:-KEEP_LOGS]:
        old.unlink(missing_ok=True)
    name = re.sub(r"\W", "", Path(sys.argv[2]).stem if sys.argv[1] == "python" else sys.argv[1], flags=re.A) or "run"
    with open(logs / f"{time.strftime('%Y%m%d-%H%M%S')}-{name}.log", "wb") as log:
        p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        pipes = [threading.Thread(target=tee, args=a) for a in ((p.stdout, sys.stdout, log), (p.stderr, sys.stderr, log))]
        for t in pipes:
            t.start()
        for t in pipes:
            t.join()
        code = p.wait()
        log.write(f"\n[exit code {code}]\n".encode())
    sys.exit(code)


if __name__ == "__main__":
    main()
