# Dynamic edit project

Scaffolded by the `dynamic-edit` skill (`scripts/scaffold.sh`). Everything is driven by
`remotion/plan.json`, so the approved plan and the render are the same artifact.

```
remotion/brand.json         colours, fonts, shape tokens (from the user config; read by src/lib/brand.ts)
remotion/plan.json          the edit. approve this before anything expensive runs
remotion/public/raw.mp4     pre-cut source
remotion/public/track.json  head track (cheap, always generated)
remotion/public/captions.json  word-level captions, [] if unused
remotion/public/cut/        RGBA PNG sequence, only for roto ranges
scripts/track_head.py       mediapipe head tracker (runs in the sync venv)
scripts/matte_frames.py     sequential matter (RVM on the GPU), writes the PNG sequence
renders/                    output
```

## Setup

```bash
uv venv --python 3.11 .venv
uv pip install --python ./.venv/bin/python opencv-contrib-python torch torchvision
# mediapipe is not installed here: track_head.py re-runs itself in the sync venv (built by install.sh).
# contrib, never plain opencv-python (cv2.ximgproc for --refine; both installed breaks it).
# Legacy `--engine u2net` also needs: backgroundremover
# First matte run downloads rvm_resnet50.pth (108 MB) into ~/.cache/rvm/.
cd remotion && pnpm install   # pnpm (or `corepack pnpm`), not npm: shared store, 0 MB per extra project
```

## Run

```bash
# always, it is faster than realtime
./.venv/bin/python scripts/track_head.py remotion/public/raw.mp4 \
  --out remotion/public/track.json

# only for the frame ranges the plan marks as roto
./.venv/bin/python scripts/matte_frames.py remotion/public/raw.mp4 \
  --out remotion/public/cut --from-frame A --to-frame B \
  --track remotion/public/track.json --cuts remotion/public/cuts.json

cd remotion
pnpm run draft     # half scale, crf 28, for checking the plan feels right
pnpm run render    # full quality
```

## Before showing anyone

Run the gates in the skill's `references/qa.md`. The two that have actually
caught failures:

- matte `dead=` must be 0
- edge safety on reframes, tested over a magenta backdrop, not by eye

Sweep frames at 4-5fps. 1fps misses dropouts entirely.
