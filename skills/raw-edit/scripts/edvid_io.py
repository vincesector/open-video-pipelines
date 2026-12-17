#!/usr/bin/env python3
"""Shared disk-IO helpers for the raw-edit skill: atomic writes, session.json,
and the ~/.edvid/sessions.json registry.

Importable:
    from edvid_io import read_json, atomic_write_json, merge_write_json, write_session, register_project

CLI (for steps driven straight from bash in SKILL.md):
    python3 edvid_io.py session --project <dir> --pipeline raw --phase cut --status awaiting-review [--notes "..."]
    python3 edvid_io.py register --project <dir> --pipeline raw

Every write goes to a tmp file in the same directory, then os.replace() into
place. A concurrent reader (chokidar in the edvid server, or an editor)
never sees a half-written file. This is agent-side hygiene, not a substitute
for the server's own backup path (~/.edvid/backups/), which is that server's
responsibility, not this skill's.
"""
import argparse
import json
import os
import sys
import time
from pathlib import Path

REGISTRY_PATH = Path.home() / ".edvid" / "sessions.json"


def read_json(path):
    p = Path(path)
    if not p.exists():
        return None
    try:
        return json.loads(p.read_text())
    except (OSError, json.JSONDecodeError) as e:
        sys.exit(f"error: could not read/parse {p}: {e}")


def atomic_write_json(path, data):
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.parent / f".{p.name}.tmp{os.getpid()}"
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    os.replace(tmp, p)


def merge_write_json(path, patch):
    """Read the existing file (or {}), shallow-merge top-level keys from
    `patch` on top, write back. Never regenerates keys the caller didn't
    pass -- this is the agent-side half of the 'mutate in place, never
    re-emit' rule. Returns the merged dict."""
    current = read_json(path) or {}
    current.update(patch)
    atomic_write_json(path, current)
    return current


def write_session(project_dir, pipeline="raw", phase=None, status=None, notes=None):
    project_dir = str(Path(project_dir).resolve())
    session_path = Path(project_dir) / "session.json"
    existing = read_json(session_path) or {}
    patch = {
        "pipeline": pipeline,
        "projectDir": project_dir,
    }
    if phase is not None:
        patch["phase"] = phase
    if status is not None:
        patch["status"] = status
    if notes is not None:
        patch["notes"] = notes
    if "createdAt" not in existing:
        patch["createdAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    return merge_write_json(session_path, patch)


def register_project(project_dir, pipeline="raw"):
    project_dir = str(Path(project_dir).resolve())
    registry = read_json(REGISTRY_PATH)
    if registry is None:
        registry = []
    for entry in registry:
        if entry.get("projectDir") == project_dir:
            return registry
    registry.append({
        "projectDir": project_dir,
        "pipeline": pipeline,
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    })
    atomic_write_json(REGISTRY_PATH, registry)
    return registry


def main():
    parser = argparse.ArgumentParser(description="edvid session/registry IO helper.")
    sub = parser.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("session", help="write/merge <project>/session.json")
    s.add_argument("--project", required=True)
    s.add_argument("--pipeline", default="raw")
    s.add_argument("--phase", choices=["cut", "style", "visual"], default=None)
    s.add_argument("--status", choices=["agent-working", "awaiting-review", "approved", "rendering", "render-ready"], default=None)
    s.add_argument("--notes", default=None)

    r = sub.add_parser("register", help="add <project> to ~/.edvid/sessions.json if missing")
    r.add_argument("--project", required=True)
    r.add_argument("--pipeline", default="raw")

    args = parser.parse_args()

    if args.cmd == "session":
        result = write_session(args.project, pipeline=args.pipeline, phase=args.phase,
                                status=args.status, notes=args.notes)
        print(json.dumps(result, indent=2))
    elif args.cmd == "register":
        result = register_project(args.project, pipeline=args.pipeline)
        print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
