#!/usr/bin/env bash
# fetch_sample.sh: download the public-domain demo clip, verify it, and trim it to the talking stretch.
#   out: demo/work/sample.mp4 (3840x2160, 30 fps constant, AAC; the 9:16 crop needs the width).
#   Source and licence: demo/SAMPLE.md
set -euo pipefail
DEMO=$(cd "$(dirname "$0")" && pwd)
WORK="$DEMO/work"
DL="$WORK/download"            # downloaded bytes live in their own folder and are never executed
RAW="$DL/farmflux.webm"
OUT="$WORK/sample.mp4"

URL="https://upload.wikimedia.org/wikipedia/commons/8/87/NASA_FARMFLUX_EARTH_VENTURE_SUBORBITAL-4_%28SVS20260920_SVS15106_EVS4_FARMFLUX_GSFC_GLENN_WOLFE_STUDIO_INTERVIEW_4096x2160_29_97fps%29.webm"
SHA256="5bf1059a758b694c4b926a8fb3abcc335168e97ef91b9c087efcaedd6cdf3535"
UA="open-video-pipelines-demo/1.0 (sample fetch for a local video-editing demo; https://github.com/vincesector/open-video-pipelines)"

# Trim, picked frame by frame (see SAMPLE.md). The file is a question-and-answer reel with black
# question cards between answers. IN sits in the pause after "In the case of livestock," and before
# "Most animals" (onset about 65.16 s), three frames after a blink so frame 0 has open eyes; OUT sits after "nitrogen oxides." (ends 112.46 s) and before
# "In addition to that" (113.06 s). Nothing fades, so no brightness fix is needed.
IN=65.05
OUT_T=112.80

sha() { shasum -a 256 "$1" | cut -d' ' -f1; }
for bin in curl ffmpeg ffprobe shasum; do command -v "$bin" >/dev/null || { echo "fetch_sample: $bin not found" >&2; exit 1; }; done
mkdir -p "$DL"

if [ -f "$RAW" ] && [ "$(sha "$RAW")" = "$SHA256" ]; then
  echo "sample: cached download verified ($RAW)"
else
  echo "sample: downloading from Wikimedia Commons (69 MB)"
  curl -fsSL --retry 3 --retry-delay 2 -A "$UA" -o "$RAW.part" "$URL"
  got=$(sha "$RAW.part")
  if [ "$got" != "$SHA256" ]; then
    rm -f "$RAW.part"
    echo "fetch_sample: sha256 mismatch (got $got, want $SHA256); the file on Commons changed, stopping" >&2
    exit 1
  fi
  mv "$RAW.part" "$RAW"
  echo "sample: sha256 verified"
fi

if [ -f "$OUT" ] && [ "$OUT" -nt "$RAW" ] && [ "$OUT" -nt "$0" ]; then
  echo "sample: $OUT is up to date"
  exit 0
fi

echo "sample: trimming $IN-$OUT_T s to $OUT"
ffmpeg -v error -y -ss "$IN" -to "$OUT_T" -i "$RAW" \
  -vf "fps=30,format=yuv420p" \
  -c:v libx264 -crf 14 -preset medium -c:a aac -b:a 192k -ar 48000 -movflags +faststart "$OUT.part.mp4"
mv "$OUT.part.mp4" "$OUT"
ffprobe -v error -select_streams v:0 -show_entries stream=width,height,r_frame_rate -show_entries format=duration \
  -of default=nw=1 "$OUT" | tr '\n' ' '; echo
