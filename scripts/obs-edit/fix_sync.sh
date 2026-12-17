#!/usr/bin/env bash
# Shift the audio of an already-recorded file relative to its video. Video is
# stream-copied (no quality loss), only the audio is re-encoded.
#
#   fix_sync.sh in.mp4 <offset_seconds|auto> [out.mp4] [--sync-engine mouth|syncnet]
#
#   auto: measure the offset first with the sync engine (default mouth = detect_sync_mouth.py,
#         ~36 s per clip). syncnet = detect_sync.py, opt-in, needs ./install.sh --with-syncnet.
#
#   negative offset: the audio was LATE, so advance it by trimming its start.
#   positive offset: the audio was EARLY, so delay it by padding its start.
#                    A typical OBS take measures around +0.240 (audio early). Measure every file; the value drifts between sessions.
#
# Sanity check afterwards by watching a hard consonant or a clap in the output.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
engine=mouth; args=()
while [ $# -gt 0 ]; do
  case "$1" in
    --sync-engine) engine="${2:?mouth or syncnet}"; shift 2 ;;
    *) args+=("$1"); shift ;;
  esac
done
set -- ${args[@]+"${args[@]}"}
in="${1:?input file}"; off="${2:?offset in seconds, e.g. -0.130, or auto}"; out="${3:-${in%.*}.synced.${in##*.}}"
if [[ "$off" == auto ]]; then
  case "$engine" in
    mouth) det="$here/detect_sync_mouth.py" ;;
    syncnet) det="$here/detect_sync.py" ;;
    *) echo "unknown --sync-engine: $engine (mouth or syncnet)" >&2; exit 2 ;;
  esac
  json="$(python3 "$det" "$in" --json)" || { echo "sync could not be measured ($engine engine); pass an offset instead" >&2; exit 1; }
  off="$(python3 -c "import json,sys; print('%.3f' % (json.load(sys.stdin)['median_offset_ms']/1000))" <<<"$json")"
  echo "measured offset ${off}s ($engine engine)"
fi
if [[ "$off" == -* ]]; then
  trim="${off#-}"
  ffmpeg -v error -y -i "$in" -c:v copy -af "atrim=start=${trim},asetpts=PTS-STARTPTS" -c:a aac -b:a 192k "$out"
else
  ms=$(python3 -c "print(int(round(float('$off')*1000)))")
  ffmpeg -v error -y -i "$in" -c:v copy -af "adelay=${ms}|${ms}" -c:a aac -b:a 192k "$out"
fi
echo "wrote $out (audio shifted by ${off}s)"
