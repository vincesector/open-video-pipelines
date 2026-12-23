#!/usr/bin/env python3
"""Delete the disposable intermediates once the user has confirmed the video is done.

NEVER run this without asking the user first. The PNG matte sequence is the bulk of
the project size and regenerating it costs ~2 minutes per minute of footage.

Usage: scripts/cleanup.py [--dry-run]
"""
import os
import shutil
import sys
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
TARGETS = [
    "remotion/public/cut",     # RGBA matte PNG sequence, the big one
    "remotion/public/frames",  # any extracted frame dumps
    "renders/qa",              # QA contact sheets
    "renders/draft.mp4",       # low-res proof render
    ".venv",                   # python env, recreate in seconds
    "remotion/node_modules",   # recreate with pnpm install
]


def size(path):
    if path.is_symlink() or path.is_file():
        return path.lstat().st_size
    return sum(os.lstat(os.path.join(d, f)).st_size for d, _, files in os.walk(path) for f in files)


def main():
    found = [t for t in TARGETS if os.path.lexists(PROJECT / t)]
    total = 0
    for t in found:
        n = size(PROJECT / t)
        total += n
        print(f"{t:<30} {n // 2**20:>6} MB")
    print(f"\n{'TOTAL RECLAIMABLE':<30} {total // 2**20:>6} MB")
    if sys.argv[1:2] == ["--dry-run"]:
        print("dry run, nothing deleted")
        return
    for t in found:
        p = PROJECT / t
        p.unlink() if p.is_symlink() or p.is_file() else shutil.rmtree(p)
    print("deleted. kept: plan.json, source, track.json, captions.json, final render")


if __name__ == "__main__":
    main()
