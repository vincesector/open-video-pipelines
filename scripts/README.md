# scripts/

Standalone scripts behind the skills (`autocut`, `align`, `matte`, `qa`, `obs-edit`), rather than
full Claude Code skills. There is no plan-then-approve gate here the way there is under `skills/`,
these are run directly (or by the skill that drives them).

## Config, venvs and optional pieces

`lib/vp_config.py` loads `style/house.json` merged with your user config (`$VIDEO_PIPELINES_CONFIG`,
`./video-pipelines.config.json` or `~/.config/video-pipelines/config.json`); `python3 scripts/lib/vp_config.py --json`
prints the result and `--get paths.venvs` one value. Scripts find their tools under `paths.venvs`
(default `~/.local/share/video-pipelines`): `venvs/mlxaudio`, `venvs/sync`, `rvm/RobustVideoMatting` (and `syncnet/` only with `--with-syncnet`).
Pinned Python requirements per area are in `requirements/` (`align`, `autocut`, `matte`, `qa`).
Most autocut and align models run through `uv run --with`, so `uv` must be on PATH.

`lib/vp_platform.py` holds every difference between macOS and Windows, and `lib/whisper_backend.py` is the Windows speech
engine. `windows/` has the second half of the installer, the `vp` launcher and the diagnostic file (`docs/WINDOWS.md`).

Optional: CrisperWhisper (verbatim ASR, best for stumble detection and Portuguese alignment) is off
unless installed with `--with-crisper`; without it autocut and align use WhisperX and print a one-line notice.

## autocut/

Chains `obs-edit/` and `align/` into one raw-in, clean-out pipeline: sync-fix, transcribe,
align, detect silences, flag likely retakes, and build a cut plan, all from a single raw
OBS `.mp4` and a single command. It reimplements none of the tools it calls, it only calls
them in the right order and writes a combined report. Two-run approval gate: the first run
(`autocut.py <raw.mp4>`) only plans and writes `plan.md` for you to read, nothing renders;
the second run (`autocut.py <raw.mp4> --render`) re-reads the plan from disk and produces
`clean.mp4`. See `autocut/README.md` for the full non-programmer walkthrough. This is driven
by the `/autocut` skill; you do not run it by hand.

## obs-edit/

Cuts mistakes and silences out of a raw OBS screen recording.

| Script | What it does |
|---|---|
| `cut_video.py <plan.json> [--force]` | The general-purpose cutter, and meant to be reused as-is. Given a plan JSON naming which time ranges of a recording to keep, it snaps every cut to a word boundary with padding, tightens any silence longer than 1.2 seconds, crossfades every join by 30ms, and writes the finished video plus caption and timemap JSON for later overlay work. |

## qa/

Three QA tools: a measured frame-by-frame "no dead frames" check, a beat-sync-from-measured-audio
helper, and a smooth-motion gate (`smooth_motion.py`, below).

### `dead_frames.py` - the "no dead frames" QA gate

Decodes a video to a downscaled (320px wide) greyscale raw stream via ffmpeg, measures
frame-to-frame mean absolute difference (MAD) in numpy, and reports % still frames,
the longest hold and where it is, any holds over `--max-hold`, and hard cuts per 10s.
No OpenCV, streams frame-by-frame rather than loading the whole video into memory, so
a 2560x1440 10-minute file runs in well under a minute.

A frame is "still" when its MAD vs the previous frame is under **0.3** (on the 320-wide
greyscale frame, 0-255 scale). That threshold is calibrated against real renders, not
guessed: H.264 encoder/compression noise alone puts a frozen frame's MAD at roughly
0.05-0.3 (measured on real renders), so 0.3 sits just above that
noise floor while staying well below real motion (median MAD ~0.7-1.3 on a moving
shot). "Hard cut" is a per-frame MAD over **8.0** (calibrated against the p90 of a
mixed talking-head + animation file), with consecutive elevated frames inside 0.25s of
each other coalesced into one cut event, since a transition ramp spans several frames,
not one. Cuts/10s is reported for visibility, it is not a gate.

**This gate is built for animation/motion-graphics renders.** A talking-head shot of a
person speaking is never truly still (breathing, blinking, micro head movement), so a
high still% on talking-head footage is expected, not a defect. Run it on
animation/motion-graphics cuts; don't gate raw talking-head footage on it.

```
python3 scripts/qa/dead_frames.py renders/example.mp4
```

```
renders/example.mp4
  window: 0.0s - 8.1s (244 frames @ 30.00fps)
  still frames: 57.6% (threshold <= 40.0%)
  longest hold: 1.10s at 6.83s (threshold <= 0.6s)
  holds over 0.6s: 3
    0.00s - 0.87s (0.87s)
    3.37s - 4.23s (0.87s)
    6.83s - 7.93s (1.10s)
  hard cuts: 0 (0.00 per 10s, reported only, not gated)
  FAIL
```

Exits 1 on FAIL (still% over `--max-still`, default 40, or any hold over `--max-hold`,
default 0.6s). `--start`/`--end` restrict the check to a window of the file.

### `beat_grid.py` - beat sync helper

Measures tempo, beat times, downbeats (every 4th beat, phase chosen to land on the
strongest onsets), onsets, and a "drop" estimate (the largest sustained RMS energy
rise, measured over a 1.5s window) from a music file, in both seconds and frames at
`--fps` (default 30). Point it at a music bed and drive cut/SFX timing off the
measured beat grid instead of placing it by hand.

Uses `librosa` (see `requirements/qa.txt`). It is usually **not** on the system python3, which
may be externally managed (`pip install` refuses outright). Run it with a venv that has librosa,
`<paths.venvs>/venvs/mlxaudio` by default:

```
<paths.venvs>/venvs/mlxaudio/bin/python3 scripts/qa/beat_grid.py music.mp3 --json beat_grid.json
```

```
music.mp3
  tempo: 103.36 BPM
  beats: 55
  downbeats: 14
  onsets: 126
  drop: 25.774s (frame 773)
```

Consuming the JSON from a Remotion component - map beat frames to cut points or SFX `from`:

```tsx
import beatGrid from "./beat_grid.json";

const { beats_frame, downbeats_frame, drop_frame } = beatGrid;

// cut the comp at every downbeat
{downbeats_frame.map((f) => (
  <Sequence from={f} key={f}><CutScene /></Sequence>
))}

// one SFX per beat
{beats_frame.map((f) => (
  <Sequence from={f} key={f}><Audio src={staticFile("sfx/tick.wav")} /></Sequence>
))}

// the drop gets its own hit
<Sequence from={drop_frame}><Audio src={staticFile("sfx/impact.wav")} /></Sequence>
```

### `smooth_motion.py` - smooth-motion gate

A slow zoom or drift on text must move every frame, evenly. Chrome re-rasterizes text at every new
scale and snaps glyphs to whole pixels, so a slow push can hold still for a few frames and then jump.
This measures a region (the headline box) frame to frame with subpixel phase correlation, over a span
where the only motion is the slow drift, and fails when frames stall or steps are uneven:
`python3 scripts/qa/smooth_motion.py video.mp4 --box x0 y0 x1 y1 [--from N] [--to N]`. Fix in
Remotion: put the moving layer on its own compositing layer (`translateZ(0)`, `will-change: transform`).

### Dead-air second pass (after a cut)

autocut deliberately treats -40 to -55 dB as word tails, and mouth clicks inside a pause keep a
silence from being capped, so a short can still carry dead air. After cutting, re-measure with
`ffmpeg -af silencedetect=noise=-38dB:d=0.7` plus the word gaps from the transcript, and trim any
no-speech pause over about 1 s (0.8 s at 1.2x speed) down to about 0.5 s before the visual edit. It is
a second QA pass, not a threshold change.

## What's not in this folder

`measure_sync.py` measures the audio/video offset from a short clap-test recording and
prints the exact Sync Offset to enter in OBS, plus the frames around the clap so you can
confirm it picked the right one.

`fix_sync.sh` shifts the audio of a recording relative to its video without touching the
video quality. Get the number from the sync detector first (or pass `auto` to measure and
apply in one go). Positive delays audio, negative advances it.

`obs-edit/detect_sync_mouth.py <video> [--windows 6] [--json]` (the default) measures the
audio/video offset straight from a talking-head recording's own lip motion against its
speech, no clap test needed. It tracks mouth opening speed with MediaPipe Face Landmarker
(Apache-2.0) and cross-correlates it with speech onsets in the 1 to 4 kHz band over several
windows, with sub-frame refinement. It prints the per-window offsets plus the pooled value in
the convention `fix_sync.sh` takes (negative = audio late, advance it; positive = audio
early, delay it), and exits non-zero when no face is found, windows disagree, or confidence
is under 0.12 (good takes score about 0.25 and up). Run `detect_sync_mouth.py --setup` once
(install.sh does it): it builds `<paths.venvs>/venvs/sync` and downloads the model with a
pinned SHA-256.

`obs-edit/detect_sync.py` is the optional SyncNet engine (`autocut --sync-engine syncnet`).
Its weights are research-only, so it is never installed by default: `install.sh
--with-syncnet` runs `obs-edit/setup_syncnet.sh`, which builds `<paths.venvs>/syncnet/`.

## audio/soundkit/

The house sound kit: processed SFX library, `event_map.json` (event to tag, plus the default level), `soundkit.py`
(`sfx`, `place`, `export`, `bed`, `audit`, `build`) and the stdlib `kit.py`. Every pipeline that makes sound goes through it;
see its `README.md`.
