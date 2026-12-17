#!/usr/bin/env python3
"""Assemble the Fase 2 `visual` block and merge it into edit.json.

Everything here is in CUT frames, timed against the cut's own re-transcription
-- never remapped from source (rule: Fase 2 times are in CUT frames,
never remapped from source). Read-modify-write on the existing edit.json:
only the `visual` key is replaced, `beats` and `style` are left untouched
(rule 1, "mutate in place, never re-emit" -- applies to the agent's
own writes too, not just the panel's).

Zooms come from `--zooms`, the output of `zoom_picker.py` after the agent has
reviewed it by hand (that script's own docstring: it is a MECHANICAL scorer,
its picks must be reviewed, not trusted). This script does not call
zoom_picker.py itself -- the review step has to stay a real step, not
something an automatic subprocess call could skip. What this script adds on
top: `style.zoomAuto` gates whether `--zooms` is honored at all (false means
zero zooms, full stop, even if a reviewed file is passed), and every kept
candidate is pruned to the hard rule of ONE push per beat -- see
`zooms_from_picker_output` below.

Music is NOT built here -- see `fetch_music.py` for fetching a bed from
Pixabay and writing `visual.music`, called separately (and after this
script, so it does not clobber the music it wrote -- this script's own
`merge_write_json` call replaces the whole `visual` key). `--music-file` /
`--music-volume` remain for the case where a bed file already sits in the
project and needs no fetching.

Usage:
    python3 build_visual.py <project-dir> --cut-transcript <transcript.cut.json>
        --fps 30 [--zooms zooms.json] [--music-file assets/bed.mp3] [--music-volume 0.18]
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from edvid_io import read_json, merge_write_json  # noqa: E402


def cut_timeline_offsets(beats):
    """Frame offset into the CUT timeline where each beat starts, from
    cumulative SOURCE beat durations (beats are not adjacent in source; the
    CUT timeline is just their durations laid end to end)."""
    offsets = {}
    running = 0
    for b in beats:
        offsets[b["id"]] = running
        running += b["out"] - b["in"]
    return offsets, running


def captions_from_transcript(transcript_path, fps):
    data = json.loads(Path(transcript_path).read_text())
    captions = []
    for seg in data.get("segments", []):
        for w in seg.get("words", []):
            captions.append({
                "word": w["word"].strip(),
                "start": round(w["start"] * fps),
                "end": round(w["end"] * fps),
            })
    return captions


# Hard rule: ONE push per beat. Composed double-moves inside one beat
# read as random. zoom_picker.py is a MECHANICAL scorer (its own docstring:
# picks must be reviewed, not trusted) and makes no attempt at this itself --
# its --min-gap is a flat time gap across the whole clip, not beat-aware, so
# two beats sitting close together can each still get a pick that's too close
# to the other's. This is that awareness, applied after the agent's own
# by-hand review of zoom_picker's output (see SKILL.md step 7).
MIN_ZOOM_GAP_S = 3.0


def zooms_from_picker_output(zooms_path, beats, offsets, fps):
    """Load zoom_picker.py's (agent-reviewed) output and enforce one push per
    beat: group candidates by which beat's CUT-frame range their anchor word
    falls in, keep only the highest-scoring one per beat, drop the rest.

    `at` is `frame_peak_start`, i.e. the anchor word's own start frame -- the
    zoom lands ON the word, never before it. `hold` is clamped to the beat's
    own end so a punch never bleeds its scale into the next beat's footage
    (beats here can be under 1.5s, shorter than zoom_picker's ~2s hold)."""
    data = json.loads(Path(zooms_path).read_text())

    beat_ranges = []
    for b in beats:
        start = offsets[b["id"]]
        beat_ranges.append((b["id"], start, start + (b["out"] - b["in"])))

    def beat_for(frame):
        for bid, start, end in beat_ranges:
            if start <= frame < end:
                return bid, end
        return None, None  # anchor falls outside every beat's cut-frame range

    candidates = []
    for z in data:
        at = z["frame_peak_start"]
        bid, beat_end = beat_for(at)
        if bid is None:
            continue
        hold = max(1, z["frame_peak_end"] - z["frame_peak_start"])
        hold = min(hold, beat_end - at)
        candidates.append({"beat": bid, "at": at, "hold": hold, "scale": z["scale"], "score": z.get("score", 0)})

    best_per_beat = {}
    for c in candidates:
        cur = best_per_beat.get(c["beat"])
        if cur is None or c["score"] > cur["score"]:
            best_per_beat[c["beat"]] = c
    kept = sorted(best_per_beat.values(), key=lambda c: c["at"])

    # Minimum-gap safety net across beat boundaries: one-per-beat alone isn't
    # enough when two short beats sit back to back.
    min_gap_frames = MIN_ZOOM_GAP_S * fps
    final = []
    for c in kept:
        if final and (c["at"] - final[-1]["at"]) < min_gap_frames:
            if c["score"] > final[-1]["score"]:
                final[-1] = c
            continue
        final.append(c)

    dropped = len(data) - len(final)
    if dropped:
        print(f"  zoom pruning: {len(data)} candidate(s) -> {len(final)} kept, "
              f"{dropped} dropped (one-per-beat / min-gap / outside any beat)")

    return [{"at": c["at"], "hold": c["hold"], "scale": c["scale"]} for c in final]


def headlines_from_beats(beats, offsets, fps, default_hold_s=2.0):
    headlines = []
    for b in beats:
        if b.get("headline"):
            headlines.append({
                "at": offsets[b["id"]],
                "hold": round(default_hold_s * fps),
                "text": b["headline"],
            })
    return headlines


def main():
    parser = argparse.ArgumentParser(description="Build the Fase 2 `visual` block and merge into edit.json.")
    parser.add_argument("project_dir")
    parser.add_argument("--cut-transcript", required=True, help="transcript.cut.json (or its repaired variant)")
    parser.add_argument("--fps", type=float, required=True)
    parser.add_argument("--zooms", default=None, help="zoom_picker.py output, already scored against the cut transcript+layout")
    parser.add_argument("--music-file", default=None, help="relative path (under remotion/public/) to a real bed file; omit if none exists")
    parser.add_argument("--music-volume", type=float, default=0.18)
    args = parser.parse_args()

    project_dir = Path(args.project_dir)
    edit_path = project_dir / "edit.json"
    edit = read_json(edit_path)
    if edit is None:
        sys.exit(f"error: {edit_path} does not exist yet -- write beats/style first")

    beats = edit.get("beats", [])
    style = edit.get("style", {})
    offsets, _total = cut_timeline_offsets(beats)

    zoom_auto = bool(style.get("zoomAuto"))
    if args.zooms and not zoom_auto:
        print(f"  style.zoomAuto is false -- ignoring {args.zooms}, writing no zooms")
    zooms = zooms_from_picker_output(args.zooms, beats, offsets, args.fps) if (args.zooms and zoom_auto) else []

    visual = {
        "captions": captions_from_transcript(args.cut_transcript, args.fps),
        "headlines": headlines_from_beats(beats, offsets, args.fps),
        "inserts": [],
        "zooms": zooms,
        "music": {"file": args.music_file, "volume": args.music_volume} if args.music_file else None,
    }

    merge_write_json(edit_path, {"visual": visual})
    print(f"merged visual block into {edit_path}")
    print(f"  captions: {len(visual['captions'])}")
    print(f"  headlines: {len(visual['headlines'])} ({[h['text'] for h in visual['headlines']]})")
    print(f"  zooms: {len(visual['zooms'])}")
    print(f"  music: {'on, ' + args.music_file if args.music_file else 'off (no local bed supplied)'}")


if __name__ == "__main__":
    main()


