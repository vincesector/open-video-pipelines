#!/usr/bin/env python3
"""Append one heartbeat JSON line to a worker's status file.

CLI:
    python3 beat.py <status-file> <worker> <phase> <step> [--detail "<text>"] [--pct N] [--artifact <path>]

Importable:
    from beat import beat
    beat(status_file, worker, phase, step, detail=None, pct=None, artifact=None)

Appends one line: {"ts", "worker", "phase", "step", "detail", "pct", "artifact"}
(null fields omitted). Single write() of the full line plus newline, then
flush + fsync before close, so a killed process never leaves a partial line
that corrupts the file for readers.
"""
import argparse
import json
import os
from datetime import datetime, timezone


def beat(status_file, worker, phase, step, detail=None, pct=None, artifact=None):
    line = {
        "ts": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "worker": worker,
        "phase": phase,
        "step": step,
    }
    if detail is not None:
        line["detail"] = detail
    if pct is not None:
        line["pct"] = pct
    if artifact is not None:
        line["artifact"] = artifact

    parent = os.path.dirname(status_file)
    if parent:
        os.makedirs(parent, exist_ok=True)

    text = json.dumps(line) + "\n"
    with open(status_file, "a") as f:
        f.write(text)
        f.flush()
        os.fsync(f.fileno())


def main():
    parser = argparse.ArgumentParser(description="Append one JSONL heartbeat line to a worker status file.")
    parser.add_argument("status_file", help="path to <worker>.jsonl")
    parser.add_argument("worker", help="worker name")
    parser.add_argument("phase", help="pipeline phase, e.g. 5_assets")
    parser.add_argument("step", help="step name, e.g. started, done, error")
    parser.add_argument("--detail", default=None, help="free text detail")
    parser.add_argument("--pct", type=float, default=None, help="percent complete")
    parser.add_argument("--artifact", default=None, help="path to produced artifact")
    args = parser.parse_args()

    beat(args.status_file, args.worker, args.phase, args.step,
         detail=args.detail, pct=args.pct, artifact=args.artifact)


if __name__ == "__main__":
    main()
