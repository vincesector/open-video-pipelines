#!/usr/bin/env bash
# prep_vertical.sh <autocut workdir> <project dir>
# Turns autocut's 16:9 clean.mp4 into this project's vertical source and inputs:
#   track the 16:9 cut, crop 9:16 around the median head x, detect cuts, track the
#   vertical file, caption words from the verbatim pass (numerals as digits).
# After this: write plan.json (see plan_common.py), then render_and_qa.sh.
set -euo pipefail
W=$1; P=$2; PY="$P/.venv/bin/python"; cd "$P"; VP=${VIDEO_PIPELINES:-$(cat .vp_root 2>/dev/null || true)}; AUTOCUT="$VP/scripts/autocut"
[ -f "$W/clean.mp4" ] || { echo "no clean.mp4 in $W (run autocut --render first)"; exit 1; }
"$PY" scripts/track_head.py "$W/clean.mp4" --model scripts/blaze_face_short_range.tflite --out "$W/track16.json" | tail -1
"$PY" scripts/crop_vertical.py "$W/clean.mp4" --track "$W/track16.json" -o remotion/public/raw.mp4
"$PY" scripts/detect_cuts.py remotion/public/raw.mp4 --out remotion/public/cuts.json | tail -1
"$PY" scripts/track_head.py remotion/public/raw.mp4 --model scripts/blaze_face_short_range.tflite --out remotion/public/track.json --cuts remotion/public/cuts.json | tail -1
if [ -f "$W/verbatim.json" ]; then python3 "$AUTOCUT/verbatim_cut_words.py" "$W" -o remotion/public/words.json; else cp "$W/captions.json" remotion/public/words.json; echo "no verbatim pass in $W, caption words come from mlx-whisper (check them in Portuguese)"; fi
cp remotion/public/track.json remotion/public/vert_track.json
python3 -c "
import json; t=json.load(open('remotion/public/track.json')); c=json.load(open('remotion/public/cuts.json'))
print('vertical source ready | detectionRate', t['detectionRate'], '| cuts:', c.get('cuts'))"
