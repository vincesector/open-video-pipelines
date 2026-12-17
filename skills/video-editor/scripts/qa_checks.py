#!/usr/bin/env python3
"""Mechanical QA checks for a render: duration, black/frozen frames, audio, captions,
zoom placement, overlay area caps, render log errors.

Scripted so the 1fps vision-review sweep only judges what a machine cannot: composition,
occlusion, cohesion, motion feel. Every check is independent and reports its own
pass/warn/fail/skipped status with evidence. A missing input file skips that check; it
never crashes the run.

Usage: python3 qa_checks.py <render.mp4> --project <project-dir> [--out <report.json>]
Exit codes: 0 all pass/skipped, 1 warns only, 2 any fail.
"""
import argparse
import json
import os
import re
import subprocess
import sys

TAIL_ALLOWANCE_S = 2.0
SHORT_FAIL_S = 0.5
SILENCE_DB = -50
SILENCE_MIN_S = 3.0
DEAD_AUDIO_DB = -90.0
OVERLAY_AREA_CAP = 0.40
CAPTION_DUP_GAP_MS = 450
CAPTION_GAP_S = 5.0
CAPTION_START_LAG_S = 3.0


def run(cmd):
    """Run a subprocess, or return None if the tool is missing (caller treats
    None, and any nonzero returncode, as 'skip this check')."""
    try:
        return subprocess.run(cmd, capture_output=True, text=True)
    except FileNotFoundError:
        return None


def ok(proc):
    return proc is not None and proc.returncode == 0


def load_json(path):
    if not os.path.exists(path):
        return None
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return None


def result(name, status, evidence):
    return {"name": name, "status": status, "evidence": evidence}


def check_duration(render, project):
    name = "duration"
    probe = load_json(os.path.join(project, "edit", "probe.json"))
    if probe is None or "duration_s" not in probe:
        return result(name, "skipped", "edit/probe.json missing or unreadable")
    proc = run(["ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", render])
    if not ok(proc):
        return result(name, "skipped", "ffprobe not available or failed on render")
    try:
        render_s = float(json.loads(proc.stdout)["format"]["duration"])
    except (KeyError, ValueError, json.JSONDecodeError):
        return result(name, "skipped", "ffprobe gave no readable duration")
    source_s = probe["duration_s"]
    delta = render_s - source_s
    evidence = f"render={render_s:.2f}s source={source_s:.2f}s delta={delta:+.2f}s"
    if delta < -SHORT_FAIL_S:
        return result(name, "fail", evidence + f" (shorter than source by >{SHORT_FAIL_S}s, probable dropped scenes/frames)")
    if delta > TAIL_ALLOWANCE_S:
        return result(name, "warn", evidence + f" (longer than source + {TAIL_ALLOWANCE_S}s tail allowance)")
    return result(name, "pass", evidence)


def check_black_frames(render, project):
    name = "black_frames"
    proc = run(["ffmpeg", "-i", render, "-vf", "blackdetect=d=0.4:pix_th=0.10", "-an", "-f", "null", "-"])
    if not ok(proc):
        return result(name, "skipped", "ffmpeg not available or blackdetect failed to run")
    hits = re.findall(r"black_start:([\d.]+) black_end:([\d.]+) black_duration:([\d.]+)", proc.stderr)
    if not hits:
        return result(name, "pass", "no blackdetect hits")
    spans = "; ".join(f"{s}-{e}s ({d}s)" for s, e, d in hits)
    return result(name, "fail", f"{len(hits)} black span(s): {spans}")


def check_frozen_frames(render, project):
    name = "frozen_frames"
    proc = run(["ffmpeg", "-i", render, "-vf", "freezedetect=n=-60dB:d=2", "-an", "-f", "null", "-"])
    if not ok(proc):
        return result(name, "skipped", "ffmpeg not available or freezedetect failed to run")
    starts = re.findall(r"freeze_start:\s*([\d.]+)", proc.stderr)
    ends = re.findall(r"freeze_end:\s*([\d.]+)", proc.stderr)
    if not starts:
        return result(name, "pass", "no freezedetect hits")
    pairs = zip(starts, ends) if len(starts) == len(ends) else zip(starts, ["?"] * len(starts))
    spans = "; ".join(f"{s}-{e}s" for s, e in pairs)
    return result(name, "warn", f"{len(starts)} freeze span(s): {spans} (motion-graphics holds can legitimately freeze)")


def check_audio(render, project):
    name = "audio"
    probe = load_json(os.path.join(project, "edit", "probe.json"))
    if probe is None:
        return result(name, "skipped", "edit/probe.json missing or unreadable")
    if not probe.get("has_audio"):
        return result(name, "skipped", "source has no audio track")
    proc = run(["ffmpeg", "-i", render, "-af",
                f"volumedetect,silencedetect=noise={SILENCE_DB}dB:d={SILENCE_MIN_S}", "-f", "null", "-"])
    if not ok(proc):
        return result(name, "skipped", "ffmpeg not available or audio analysis failed to run")
    mean_match = re.search(r"mean_volume:\s*(-?[\d.]+) dB", proc.stderr)
    if mean_match is None:
        return result(name, "skipped", "no volumedetect output (render has no audio stream?)")
    mean_db = float(mean_match.group(1))
    if mean_db <= DEAD_AUDIO_DB:
        return result(name, "fail", f"mean_volume={mean_db}dB, effectively silent, but source had audio")
    silences = re.findall(
        r"silence_start:\s*([\d.]+).*?silence_end:\s*([\d.]+) \| silence_duration:\s*([\d.]+)", proc.stderr, re.DOTALL)
    if silences:
        spans = "; ".join(f"{s}-{e}s ({d}s)" for s, e, d in silences)
        return result(name, "warn", f"mean_volume={mean_db}dB; long silence(s): {spans} (comp audio wiring may have dropped a segment)")
    return result(name, "pass", f"mean_volume={mean_db}dB, no long silences")


def check_captions(render, project):
    name = "captions"
    captions_path = os.path.join(project, "remotion", "public", "captions.json")
    captions = load_json(captions_path)
    if captions is None:
        return result(name, "skipped", f"{captions_path} not found")
    transcript = (load_json(os.path.join(project, "transcript.json"))
                  or load_json(os.path.join(project, "edit", "transcript.json")))
    words = [(w["start"] * 1000, w["end"] * 1000)
             for seg in (transcript.get("segments", []) if transcript else [])
             for w in seg.get("words", [])]

    issues = []
    caps = sorted(captions, key=lambda c: c["startMs"])
    for c in caps:
        if c["endMs"] <= c["startMs"]:
            issues.append(f"token '{c['text']}' endMs<=startMs ({c['startMs']}-{c['endMs']})")
    for a, b in zip(caps, caps[1:]):
        gap = b["startMs"] - a["endMs"]
        if a["text"].strip().lower() == b["text"].strip().lower() and gap < CAPTION_DUP_GAP_MS:
            issues.append(f"adjacent duplicate '{a['text']}' {gap}ms apart")

    if words:
        merged = []
        for c in caps:
            if merged and c["startMs"] <= merged[-1][1]:
                merged[-1] = (merged[-1][0], max(merged[-1][1], c["endMs"]))
            else:
                merged.append((c["startMs"], c["endMs"]))
        for (_, e1), (s2, _) in zip(merged, merged[1:]):
            gap_ms = s2 - e1
            if gap_ms > CAPTION_GAP_S * 1000 and any(e1 < w_end and w_start < s2 for w_start, w_end in words):
                issues.append(f"coverage gap {gap_ms / 1000:.1f}s ({e1 / 1000:.1f}-{s2 / 1000:.1f}s) with transcript words present")
        first_word_start = min(w[0] for w in words)
        if caps and (caps[0]["startMs"] - first_word_start) > CAPTION_START_LAG_S * 1000:
            lag = (caps[0]["startMs"] - first_word_start) / 1000
            issues.append(f"first caption starts {lag:.1f}s after first spoken word")

    if issues:
        return result(name, "fail", "; ".join(issues))
    return result(name, "pass", f"{len(caps)} captions, no integrity issues")


def _time_in_run(t, runs):
    return next((r for r in runs if r["start"] <= t <= r["end"]), None)


def check_zoom_placement(render, project):
    name = "zoom_placement"
    zooms = load_json(os.path.join(project, "edit", "zooms.json"))
    layout = load_json(os.path.join(project, "edit", "layout.json"))
    if zooms is None or layout is None:
        return result(name, "skipped", "edit/zooms.json and/or edit/layout.json not found")
    runs = layout.get("runs", [])
    issues = []
    for z in zooms:
        anchor = z.get("t_word_start", z.get("t_start"))
        if anchor is None and z.get("frame_in") is not None and layout.get("fps"):
            anchor = z["frame_in"] / layout["fps"]
        label = z.get("word") or z.get("anchor_word") or z.get("phrase", "?")
        if anchor is None:
            issues.append(f"zoom '{label}' has no resolvable anchor time")
            continue
        run = _time_in_run(anchor, runs)
        run_type = (run or {}).get("layout") or (run or {}).get("label")
        if run is None:
            issues.append(f"zoom '{label}' at {anchor:.2f}s falls outside any layout run")
        elif run_type != "talking_head":
            issues.append(f"zoom '{label}' at {anchor:.2f}s lands in a '{run_type}' run, not talking_head")
    if issues:
        return result(name, "fail", "; ".join(issues))
    return result(name, "pass", f"{len(zooms)} zoom(s), all anchored inside talking_head runs")


def _rects_intersect(a, b):
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    return not (ax + aw <= bx or bx + bw <= ax or ay + ah <= by or by + bh <= ay)


def check_overlay_caps(render, project):
    name = "overlay_caps"
    scene_plan = load_json(os.path.join(project, "edit", "scene-plan.json"))
    if scene_plan is None:
        return result(name, "skipped", "edit/scene-plan.json not found")
    layout = load_json(os.path.join(project, "edit", "layout.json")) or {}
    interview = load_json(os.path.join(project, "edit", "interview.json")) or {}
    probe = load_json(os.path.join(project, "edit", "probe.json")) or {}
    aspect = interview.get("aspect") or probe.get("aspect") or ""
    canvas_w = canvas_h = None
    if "x" in aspect:
        try:
            canvas_w, canvas_h = (int(v) for v in aspect.split("x"))
        except ValueError:
            pass
    runs = layout.get("runs", [])

    issues, found_any = [], False
    for scene in scene_plan.get("scenes", []):
        for ov in scene.get("overlays", []):
            found_any = True
            oid = ov.get("overlay_id", "?")
            max_pct = ov.get("max_area_pct")
            rect = (ov.get("position") or {}).get("rect")
            if max_pct is not None and max_pct > OVERLAY_AREA_CAP:
                issues.append(f"overlay '{oid}' max_area_pct={max_pct} exceeds {OVERLAY_AREA_CAP}")
            if rect and canvas_w and canvas_h:
                pct = (rect[2] * rect[3]) / (canvas_w * canvas_h)
                if pct > OVERLAY_AREA_CAP:
                    issues.append(f"overlay '{oid}' rect area {pct:.0%} exceeds {OVERLAY_AREA_CAP:.0%}")
                t_mid = (ov.get("t_in", 0) + ov.get("t_out", 0)) / 2
                face_zone = (_time_in_run(t_mid, runs) or {}).get("face_zone")
                if face_zone and _rects_intersect(rect, (face_zone["x"], face_zone["y"], face_zone["w"], face_zone["h"])):
                    issues.append(f"overlay '{oid}' rect intersects face_zone in its active run")
    if not found_any:
        return result(name, "skipped", "scene-plan.json has no overlays")
    if issues:
        return result(name, "fail", "; ".join(issues))
    return result(name, "pass", "all overlays within area cap and clear of face_zone")


def check_render_log(render, project):
    name = "render_log"
    log_path = f"{render}.render.log"
    if not os.path.exists(log_path):
        return result(name, "skipped", f"{log_path} not found")
    patterns = ("Error", "error TS", "Cannot find", "ENOENT")
    with open(log_path, errors="replace") as f:
        hits = [line.strip() for line in f if any(p in line for p in patterns)]
    if hits:
        more = f" (+{len(hits) - 10} more)" if len(hits) > 10 else ""
        return result(name, "warn", "; ".join(hits[:10]) + more)
    return result(name, "pass", "no error patterns found in render log")


CHECKS = [check_duration, check_black_frames, check_frozen_frames, check_audio,
          check_captions, check_zoom_placement, check_overlay_caps, check_render_log]


def main():
    parser = argparse.ArgumentParser(description="Run mechanical QA checks against a render, near-zero tokens.")
    parser.add_argument("render", help="path to the rendered video")
    parser.add_argument("--project", required=True, help="project directory (edit/, transcript.json, remotion/)")
    parser.add_argument("--out", default=None, help="output JSON path (default: <project>/edit/qa/qa-checks.json)")
    args = parser.parse_args()

    if not os.path.exists(args.render):
        sys.exit(f"error: render not found: {args.render}")

    out_path = args.out or os.path.join(args.project, "edit", "qa", "qa-checks.json")
    checks = []
    for fn in CHECKS:
        try:
            checks.append(fn(args.render, args.project))
        except Exception as e:
            checks.append(result(fn.__name__, "skipped", f"check crashed: {e}"))

    summary = {"pass": 0, "warn": 0, "fail": 0, "skipped": 0}
    for c in checks:
        summary[c["status"]] += 1

    report = {"render": args.render, "checked_at_note": "timestamps from ffprobe not wall clock",
              "checks": checks, "summary": summary}
    out_dir = os.path.dirname(out_path)
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
    with open(out_path, "w") as f:
        json.dump(report, f, indent=2)

    width = max(len(c["name"]) for c in checks)
    print(f"{'CHECK'.ljust(width)}  STATUS   EVIDENCE")
    for c in checks:
        evidence = c["evidence"] if len(c["evidence"]) <= 100 else c["evidence"][:97] + "..."
        print(f"{c['name'].ljust(width)}  {c['status'].upper():<7}  {evidence}")
    print(f"\n{summary['pass']} pass, {summary['warn']} warn, {summary['fail']} fail, {summary['skipped']} skipped -> {out_path}")

    if summary["fail"] > 0:
        sys.exit(2)
    if summary["warn"] > 0:
        sys.exit(1)
    sys.exit(0)


if __name__ == "__main__":
    main()
