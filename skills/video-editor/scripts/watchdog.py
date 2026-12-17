#!/usr/bin/env python3
"""Bounded poll loop over heartbeat files. NOT a daemon, exits on its own.

CLI:
    python3 watchdog.py --status-dir <dir> (--expect worker1,worker2 | --expect-file <json>) \\
        [--stale-sec 180] [--poll-sec 15] [--timeout-min 30] [--pid-file-dir <dir>]

--expect-file format: {"workers": ["name1", "name2"], "renders": ["render-draft"]}
Renders get the tighter default staleness of 120s and a live PID check;
plain workers default to 180s.

Every poll-sec, reads the last valid JSON line of <status-dir>/<worker>.jsonl
for every worker still pending, tolerating a trailing partial line (falls
back to the previous line). Missing files are "not started yet", but the
time since watchdog start counts against that worker's staleness budget.

Exit codes:
    0 - every expected worker reached step "done"
    2 - a worker errored, stalled, or (for renders) its PID died
    3 - total runtime exceeded --timeout-min
"""
import argparse
import json
import os
import sys
import time
from datetime import datetime, timezone


def parse_ts(ts):
    if not ts:
        return None
    try:
        return datetime.strptime(ts, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc).timestamp()
    except ValueError:
        return None


def read_last_beat(path):
    """Return the last valid JSON line as a dict, or None if unavailable.

    Tolerates a trailing partial line (a writer killed mid-write): if the
    last line fails to parse, falls back to the line before it.
    """
    try:
        with open(path, "r") as f:
            text = f.read()
    except OSError:
        return None

    lines = [l for l in text.splitlines() if l.strip()]
    if not lines:
        return None

    candidates = [lines[-1]]
    if len(lines) > 1:
        candidates.append(lines[-2])

    for line in candidates:
        try:
            return json.loads(line)
        except json.JSONDecodeError:
            continue
    return None


def pid_alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def build_roster(args):
    if args.expect_file:
        with open(args.expect_file, "r") as f:
            spec = json.load(f)
        workers = spec.get("workers", [])
        renders = spec.get("renders", [])
    elif args.expect:
        workers = [w.strip() for w in args.expect.split(",") if w.strip()]
        renders = []
    else:
        sys.exit("error: need --expect or --expect-file")

    worker_stale = args.stale_sec if args.stale_sec is not None else 180
    render_stale = args.stale_sec if args.stale_sec is not None else 120

    roster = {}
    for w in workers:
        roster[w] = {"is_render": False, "stale_sec": worker_stale}
    for w in renders:
        roster[w] = {"is_render": True, "stale_sec": render_stale}
    if not roster:
        sys.exit("error: expected roster is empty")
    return roster


def main():
    parser = argparse.ArgumentParser(description="Bounded poll loop over worker heartbeat files.")
    parser.add_argument("--status-dir", required=True, help="directory containing <worker>.jsonl files")
    parser.add_argument("--expect", default=None, help="comma-separated worker names")
    parser.add_argument("--expect-file", default=None, help="JSON file: {\"workers\": [...], \"renders\": [...]}")
    parser.add_argument("--stale-sec", type=int, default=None, help="override default staleness for all workers")
    parser.add_argument("--poll-sec", type=int, default=15)
    parser.add_argument("--timeout-min", type=float, default=30)
    parser.add_argument("--pid-file-dir", default=None, help="defaults to --status-dir")
    args = parser.parse_args()

    roster = build_roster(args)
    pid_dir = args.pid_file_dir or args.status_dir
    timeout_sec = args.timeout_min * 60

    start_time = time.time()
    first_beat = {}
    last_beat = {}
    done = set()

    while True:
        now = time.time()
        running_desc = []

        for name, meta in roster.items():
            if name in done:
                continue

            path = os.path.join(args.status_dir, f"{name}.jsonl")
            rec = read_last_beat(path)

            if rec is None:
                age = now - start_time
                if age > meta["stale_sec"]:
                    print(f"STALLED {name}: last beat {int(age)}s ago at step not_started")
                    sys.exit(2)
                running_desc.append(f"{name}({int(age)}s ago, not_started)")
                continue

            ts_val = parse_ts(rec.get("ts"))
            if name not in first_beat and ts_val is not None:
                first_beat[name] = ts_val
            if ts_val is not None:
                last_beat[name] = ts_val

            step = rec.get("step", "?")

            if step == "error":
                print(f"ERRORED {name}: {rec.get('detail', '')}")
                sys.exit(2)

            if step == "done":
                done.add(name)
                continue

            if meta["is_render"]:
                pid_path = os.path.join(pid_dir, f"{name}.pid")
                if os.path.exists(pid_path):
                    try:
                        with open(pid_path, "r") as pf:
                            pid = int(pf.read().strip())
                        if not pid_alive(pid):
                            print(f"DIED {name}: pid {pid} gone")
                            sys.exit(2)
                    except (ValueError, OSError):
                        pass

            age = now - ts_val if ts_val is not None else now - start_time
            if age > meta["stale_sec"]:
                print(f"STALLED {name}: last beat {int(age)}s ago at step {step}")
                sys.exit(2)

            running_desc.append(f"{name}({int(age)}s ago, {step})")

        summary = f"[watchdog {time.strftime('%H:%M:%S')}] done {len(done)}/{len(roster)}"
        if running_desc:
            summary += " | running: " + ", ".join(running_desc)
        print(summary)
        sys.stdout.flush()

        if len(done) == len(roster):
            print("SUCCESS all workers done")
            for name in roster:
                dur = last_beat.get(name, now) - first_beat.get(name, now)
                print(f"  {name}: {dur:.0f}s")
            sys.exit(0)

        elapsed = now - start_time
        if elapsed > timeout_sec:
            pending = [n for n in roster if n not in done]
            print(f"TIMEOUT after {int(elapsed)}s, pending: {', '.join(pending)}")
            sys.exit(3)

        time.sleep(args.poll_sec)


if __name__ == "__main__":
    main()
