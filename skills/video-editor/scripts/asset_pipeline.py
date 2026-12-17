#!/usr/bin/env python3
"""Batch asset generation: replaces one subagent per asset with one script.

For every asset in a manifest: generate the raw PNG (gen_image_asset.py logic,
shelled out), key/trim it if it's a chroma cutout (key_and_trim.py) or copy it
straight through if it's a full-bleed plate, then drop a checkerboard/plate QA
composite (checkerboard_composite.py). Runs a thread pool since each
generation is an independent `codex exec` call. Idempotent: an asset whose
final output already exists is skipped unless --force. One asset failing
does not stop the rest.

Heartbeats go to a single worker name (--worker, default "asset-pipeline") so
one main-session watchdog.py with roster ["asset-pipeline"] supervises the
whole batch instead of one worker per asset. Per-asset outcomes beat as
asset_done/asset_error, not the bare done/error strings: those are reserved
for the pipeline's own single terminal beat, written once after every asset
has been processed. Otherwise a watchdog reading only the last line of the
shared status file could mistake one asset finishing, or failing, for the
whole batch being finished, or dead, while siblings are still running.

CLI:
    python3 asset_pipeline.py <manifest.json> [--concurrency 3]
        [--status-file <path>] [--worker asset-pipeline] [--timeout 600]
        [--force] [--only id1,id2]
"""
import argparse
import json
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
from beat import beat  # noqa: E402

PHASE = "5_assets"


def die(msg):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(1)


def load_manifest(manifest_path):
    try:
        with open(manifest_path) as f:
            data = json.load(f)
    except (OSError, json.JSONDecodeError) as e:
        die(f"could not read manifest: {e}")
    assets = data.get("assets", [])
    if not assets:
        die("manifest has no assets")
    seen = set()
    for a in assets:
        if not all(k in a for k in ("id", "prompt", "out")):
            die(f"asset missing required field (id/prompt/out): {a}")
        if a["id"] in seen:
            die(f"duplicate asset id in manifest: {a['id']}")
        seen.add(a["id"])
    return data.get("defaults", {}), assets, seen


def resolve_asset(defaults, asset, project_root):
    cfg = {**defaults, **asset}
    cfg["out"] = project_root / asset["out"]
    return cfg


def run(cmd, log_path=None):
    """Run a subprocess, optionally appending its output to a log file."""
    result = subprocess.run(cmd, capture_output=True, text=True)
    text = (result.stdout or "") + (result.stderr or "")
    if log_path:
        with open(log_path, "a") as f:
            f.write(f"$ {' '.join(cmd)}\n{text}\n")
    return result.returncode == 0, text


def tail(text):
    lines = text.strip().splitlines()
    return lines[-1] if lines else "unknown error"


def process_asset(cfg, project_root, status_file, worker, timeout):
    aid = cfg["id"]
    out_path = cfg["out"]
    chroma = cfg.get("chroma", True)
    plate_color = cfg.get("plate_color", "#F3EEE3")
    label = cfg.get("label", aid)
    started = time.time()

    def hb(step, detail=None, artifact=None):
        if status_file:
            beat(status_file, worker, PHASE, step, detail=detail, artifact=artifact)

    def fail(step, text):
        hb("asset_error", detail=f"{aid} {step} failed: {tail(text)}")
        return {"id": aid, "status": "failed", "step": step, "log": str(log_path),
                "duration": time.time() - started}

    raw_dir = out_path.parent / "_raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    raw_path = raw_dir / f"{aid}_raw.png"
    log_path = raw_dir / f"{aid}_raw.log"

    hb("gen_started", detail=aid)
    gen_cmd = [
        sys.executable, str(SCRIPT_DIR / "gen_image_asset.py"),
        "--prompt", cfg["prompt"], "--out", str(raw_path),
        "--log", str(log_path), "--timeout", str(timeout),
    ]
    if chroma:
        gen_cmd.append("--append-chroma")
    ok, text = run(gen_cmd)
    if not ok:
        return fail("gen", text)
    hb("gen_done", detail=aid, artifact=str(raw_path))

    if chroma:
        key_cmd = [
            sys.executable, str(SCRIPT_DIR / "key_and_trim.py"), str(raw_path), str(out_path),
            "--fuzz", str(cfg.get("fuzz", 28)), "--erode", str(cfg.get("erode", 1)),
        ]
        ok, text = run(key_cmd, log_path=log_path)
        if not ok:
            return fail("key", text)
    else:
        try:
            shutil.copy(raw_path, out_path)
        except OSError as e:
            return fail("copy", str(e))
    hb("keyed", detail=aid, artifact=str(out_path))

    qa_dir = project_root / "edit" / "qa" / "asset-qa"
    qa_dir.mkdir(parents=True, exist_ok=True)
    qa_cmd = [
        sys.executable, str(SCRIPT_DIR / "checkerboard_composite.py"), str(out_path),
        "--out-dir", str(qa_dir), "--plate-color", plate_color, "--label", label,
    ]
    ok, text = run(qa_cmd, log_path=log_path)
    if not ok:
        return fail("composite", text)
    hb("composited", detail=aid, artifact=str(qa_dir))

    hb("asset_done", detail=aid, artifact=str(out_path))
    return {"id": aid, "status": "ok", "step": None, "log": str(log_path), "duration": time.time() - started}


def main():
    parser = argparse.ArgumentParser(description="Batch asset pipeline: generate, key/trim, QA-composite every asset in a manifest.")
    parser.add_argument("manifest", help="path to asset-manifest.json")
    parser.add_argument("--concurrency", type=int, default=3)
    parser.add_argument("--status-file", default=None, help="heartbeat JSONL path, appended via beat.py")
    parser.add_argument("--worker", default="asset-pipeline", help="worker name for heartbeats")
    parser.add_argument("--timeout", type=int, default=600, help="per-asset codex exec timeout in seconds")
    parser.add_argument("--force", action="store_true", help="regenerate even if the final output already exists")
    parser.add_argument("--only", default=None, help="comma-separated asset ids to regenerate, implies --force for those ids")
    args = parser.parse_args()

    manifest_path = Path(args.manifest).resolve()
    project_root = manifest_path.parent.parent
    defaults, raw_assets, all_ids = load_manifest(manifest_path)

    only_ids = {s.strip() for s in args.only.split(",") if s.strip()} if args.only else None
    if only_ids:
        missing = only_ids - all_ids
        if missing:
            die(f"--only id(s) not found in manifest: {', '.join(sorted(missing))}")
        raw_assets = [a for a in raw_assets if a["id"] in only_ids]

    resolved = [resolve_asset(defaults, a, project_root) for a in raw_assets]
    status_file = str(Path(args.status_file).resolve()) if args.status_file else None
    force = args.force or bool(only_ids)

    results = {}
    to_run = []
    for cfg in resolved:
        if cfg["out"].exists() and not force:
            print(f"[cached] {cfg['id']} -> {cfg['out']}")
            if status_file:
                beat(status_file, args.worker, PHASE, "asset_done", detail=f"{cfg['id']} cached", artifact=str(cfg["out"]))
            results[cfg["id"]] = {"id": cfg["id"], "status": "cached", "step": None, "log": None, "duration": 0.0}
        else:
            to_run.append(cfg)

    start_all = time.time()
    if to_run:
        with ThreadPoolExecutor(max_workers=max(1, args.concurrency)) as pool:
            futures = {pool.submit(process_asset, cfg, project_root, status_file, args.worker, args.timeout): cfg for cfg in to_run}
            for fut in as_completed(futures):
                cfg = futures[fut]
                try:
                    res = fut.result()
                except Exception as e:
                    if status_file:
                        beat(status_file, args.worker, PHASE, "asset_error", detail=f"{cfg['id']} crashed: {e}")
                    res = {"id": cfg["id"], "status": "failed", "step": "exception", "log": None, "duration": 0.0}
                results[cfg["id"]] = res
                if res["status"] == "ok":
                    print(f"[ok] {cfg['id']} ({res['duration']:.1f}s)")
                else:
                    print(f"[failed] {cfg['id']} at {res['step']} ({res['duration']:.1f}s) - see {res['log']}")
    total_time = time.time() - start_all

    ordered = [results[cfg["id"]] for cfg in resolved]
    report = {
        "manifest": str(manifest_path),
        "generated": len(ordered),
        "ok": sum(1 for r in ordered if r["status"] == "ok"),
        "cached": sum(1 for r in ordered if r["status"] == "cached"),
        "failed": sum(1 for r in ordered if r["status"] == "failed"),
        "duration_sec": round(total_time, 1),
        "assets": {r["id"]: {"status": r["status"], "failed_step": r["step"], "log": r["log"],
                              "duration_sec": round(r["duration"], 1)} for r in ordered},
    }
    report_path = manifest_path.parent / "asset-pipeline-report.json"
    with open(report_path, "w") as f:
        json.dump(report, f, indent=2)

    print("\n" + "-" * 56)
    print(f"{'id':<28} {'status':<8} {'time':>6}")
    for r in ordered:
        print(f"{r['id']:<28} {r['status']:<8} {r['duration']:>5.1f}s")
    print("-" * 56)
    print(f"total {len(ordered)} | ok {report['ok']} | cached {report['cached']} | failed {report['failed']} | wall {total_time:.1f}s")
    print(f"report: {report_path}")

    if status_file:
        beat(status_file, args.worker, PHASE, "done",
             detail=f"{report['ok']} ok, {report['cached']} cached, {report['failed']} failed", pct=100)

    sys.exit(2 if report["failed"] else 0)


if __name__ == "__main__":
    main()
