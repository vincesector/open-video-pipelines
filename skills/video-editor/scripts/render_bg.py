#!/usr/bin/env python3
"""MAIN SESSION ONLY. Never launch this from inside a subagent. A background
job started inside a subagent dies when the subagent's turn ends.

Usage: render_bg.py <remotion-project-dir> <composition-id> <output-file> <status-file> [extra remotion args...]

The only way renders are launched. Wraps `remotion render`, beating
heartbeats into <status-file> as it goes so a killed or stalled render is
visible to watchdog.py within seconds instead of silently hanging.
Staleness detection is the watchdog's job, not this script's.
"""
import os
import re
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts" / "lib"))
import vp_platform  # noqa: E402
from beat import beat  # noqa: E402


def main():
    if len(sys.argv) < 5:
        sys.exit("usage: render_bg.py <remotion-project-dir> <composition-id> <output-file> <status-file> [extra remotion args...]")
    project, comp, output, status, *extra = sys.argv[1:]
    worker = "render-" + os.path.basename(output).removesuffix(".mp4")
    log_path = Path(f"{output}.render.log").absolute()
    status = os.path.abspath(status)
    os.makedirs(os.path.dirname(status), exist_ok=True)
    log_path.parent.mkdir(parents=True, exist_ok=True)
    pid_file = Path(status).parent / f"{worker}.pid"
    pid_file.write_text(f"{os.getpid()}\n")
    try:
        beat(status, worker, "render", "started", detail=f"{comp} -> {output}")
        if not os.path.isdir(project):
            beat(status, worker, "render", "error", detail=f"project dir not found: {project}")
            sys.exit(1)
        last = 0.0
        with open(log_path, "w", encoding="utf-8") as log:
            p = subprocess.Popen([*vp_platform.remotion_cmd(os.path.abspath(project)), "render", comp, output,
                                  "--color-space=bt709", *extra], cwd=project, stdout=subprocess.PIPE,
                                 stderr=subprocess.STDOUT, text=True, errors="replace")
            for line in p.stdout:
                log.write(line)
                log.flush()
                m = re.search(r"\d+/\d+", line)
                if (m or "Rendered" in line) and time.time() - last >= 10:
                    beat(status, worker, "render", "rendering", detail=m.group(0) if m else line.strip())
                    last = time.time()
            code = p.wait()
        if code == 0:
            beat(status, worker, "render", "done", artifact=output)
        else:
            tail = log_path.read_text(encoding="utf-8")[-200:].replace("\n", " ")
            beat(status, worker, "render", "error", detail=tail)
        sys.exit(code)
    finally:
        pid_file.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
