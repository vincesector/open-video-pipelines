#!/usr/bin/env python3
"""Beat sync helper, for a kinetic-film workflow.

Measures tempo, beat times, downbeats, onsets, and a "drop" estimate from a
music file, so cut and SFX timing can be driven off real measured timestamps
instead of placed by hand. See scripts/README.md for how to feed the output
into a Remotion comp.

Needs librosa (see requirements/qa.txt), which is usually NOT on the system python3 (and a
system python may be externally managed, so a plain `pip install` is refused). Run it with the
venv that has librosa, `<paths.venvs>/venvs/mlxaudio` by default (`paths.venvs` from
scripts/lib/vp_config.py):

    <paths.venvs>/venvs/mlxaudio/bin/python3 scripts/qa/beat_grid.py <audio>
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
import vp_config  # noqa: E402
import vp_platform  # noqa: E402

_VENV_PY = vp_platform.venv_python(vp_config.venvs_dir() / "venvs" / "mlxaudio", "python3")

try:
    import librosa
    import numpy as np
except ImportError:
    sys.exit(
        "librosa not found on this python. Run with the venv that has it (requirements/qa.txt):\n"
        + ("  vp uv run --with-requirements requirements/qa.txt python scripts/qa/beat_grid.py <audio>" if vp_platform.IS_WINDOWS
           else f"  {_VENV_PY} scripts/qa/beat_grid.py <audio>")
    )

DROP_WINDOW_S = 1.5  # "sustained" rise window for the drop estimate


def to_frames(times_s, fps):
    return [round(t * fps) for t in times_s]


def find_downbeats(beats, beat_frame_idx, onset_env):
    """Every 4th beat, phase chosen to land on the strongest onsets."""
    best_phase, best_score = 0, -1.0
    for phase in range(4):
        idx = beat_frame_idx[phase::4]
        score = float(onset_env[idx].sum()) if len(idx) else 0.0
        if score > best_score:
            best_score, best_phase = score, phase
    return beats[best_phase::4]


def find_drop(y, sr):
    """Largest sustained energy rise: biggest increase in smoothed RMS over DROP_WINDOW_S."""
    rms = librosa.feature.rms(y=y)[0]
    times = librosa.frames_to_time(np.arange(len(rms)), sr=sr)
    smoothed = np.convolve(rms, np.ones(5) / 5, mode="same")
    hop = 512
    win = max(1, int(DROP_WINDOW_S * sr / hop))
    if len(smoothed) <= win:
        return None
    rise = smoothed[win:] - smoothed[:-win]
    i = int(np.argmax(rise)) + win
    return float(times[i])


def main():
    ap = argparse.ArgumentParser(description="Beat sync helper (kinetic-film method)")
    ap.add_argument("audio")
    ap.add_argument("--json", help="write report to this path")
    ap.add_argument("--bpm", type=float, help="tempo hint to bias the beat tracker")
    ap.add_argument("--fps", type=float, default=30.0, help="frame rate for the frame-time columns (default 30)")
    args = ap.parse_args()

    y, sr = librosa.load(args.audio, sr=None, mono=True)

    beat_kwargs = {"y": y, "sr": sr, "units": "frames"}
    if args.bpm:
        beat_kwargs["start_bpm"] = args.bpm
    tempo, beat_frames = librosa.beat.beat_track(**beat_kwargs)
    tempo = float(np.atleast_1d(tempo)[0])
    beats = librosa.frames_to_time(beat_frames, sr=sr)

    onset_env = librosa.onset.onset_strength(y=y, sr=sr)
    onsets = librosa.onset.onset_detect(onset_envelope=onset_env, sr=sr, units="time")

    beat_env_idx = np.clip(beat_frames, 0, len(onset_env) - 1)
    downbeats = find_downbeats(beats, beat_env_idx, onset_env)

    drop_t = find_drop(y, sr)

    report = {
        "audio": args.audio,
        "fps": args.fps,
        "tempo_bpm": round(tempo, 2),
        "beats_s": [round(t, 3) for t in beats.tolist()],
        "beats_frame": to_frames(beats, args.fps),
        "downbeats_s": [round(t, 3) for t in downbeats.tolist()],
        "downbeats_frame": to_frames(downbeats, args.fps),
        "onsets_s": [round(t, 3) for t in onsets.tolist()],
        "onsets_frame": to_frames(onsets, args.fps),
        "drop_s": round(drop_t, 3) if drop_t is not None else None,
        "drop_frame": round(drop_t * args.fps) if drop_t is not None else None,
    }

    if args.json:
        with open(args.json, "w") as f:
            json.dump(report, f, indent=2)

    print(f"{args.audio}")
    print(f"  tempo: {tempo:.2f} BPM")
    print(f"  beats: {len(beats)}")
    print(f"  downbeats: {len(downbeats)}")
    print(f"  onsets: {len(onsets)}")
    print(f"  drop: {report['drop_s']}s (frame {report['drop_frame']})" if drop_t is not None else "  drop: none found")


if __name__ == "__main__":
    main()
