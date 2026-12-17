#!/bin/bash
# MAIN SESSION ONLY. Never launch this from inside a subagent. A background
# job started inside a subagent dies when the subagent's turn ends.
#
# Usage: render_bg.sh <remotion-project-dir> <composition-id> <output-file> <status-file> [extra remotion args...]
#
# The only way renders are launched. Wraps `npx remotion render`, beating
# heartbeats into <status-file> as it goes so a killed or stalled render is
# visible to watchdog.py within seconds instead of silently hanging.
#
# No `timeout` command exists on this Mac: do not use it here. Staleness
# detection is the watchdog's job, not this script's.

# Note: no `set -u`. macOS ships bash 3.2, where nounset throws
# "unbound variable" on an empty array expansion like "${EXTRA_ARGS[@]}"
# when no extra remotion args are passed, which is the common case.
set -o pipefail

if [ "$#" -lt 4 ]; then
    echo "usage: render_bg.sh <remotion-project-dir> <composition-id> <output-file> <status-file> [extra remotion args...]" >&2
    exit 1
fi

PROJECT_DIR="$1"
COMPOSITION_ID="$2"
OUTPUT_FILE="$3"
STATUS_FILE="$4"
shift 4
EXTRA_ARGS=("$@")

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
WORKER="render-$(basename "$OUTPUT_FILE" .mp4)"
STATUS_DIR="$(dirname "$STATUS_FILE")"
LOG_FILE="$OUTPUT_FILE.render.log"

mkdir -p "$STATUS_DIR"
mkdir -p "$(dirname "$OUTPUT_FILE")"
: > "$LOG_FILE"

PID_FILE="$STATUS_DIR/$WORKER.pid"
echo $$ > "$PID_FILE"

cleanup() {
    rm -f "$PID_FILE"
}
trap cleanup EXIT

beat() {
    local step="$1"
    shift
    python3 "$SCRIPT_DIR/beat.py" "$STATUS_FILE" "$WORKER" "render" "$step" "$@"
}

beat started --detail "$COMPOSITION_ID -> $OUTPUT_FILE"

if ! cd "$PROJECT_DIR"; then
    beat error --detail "project dir not found: $PROJECT_DIR"
    exit 1
fi

last_beat_time=0

npx remotion render "$COMPOSITION_ID" "$OUTPUT_FILE" --color-space=bt709 "${EXTRA_ARGS[@]}" 2>&1 | while IFS= read -r line; do
    echo "$line" >> "$LOG_FILE"
    if [[ "$line" =~ [0-9]+/[0-9]+ ]] || [[ "$line" == *"Rendered"* ]]; then
        now=$(date +%s)
        if (( now - last_beat_time >= 10 )); then
            progress=$(echo "$line" | grep -oE '[0-9]+/[0-9]+' | head -1)
            if [ -z "$progress" ]; then
                progress="$line"
            fi
            beat rendering --detail "$progress"
            last_beat_time=$now
        fi
    fi
done
RENDER_EXIT="${PIPESTATUS[0]}"

if [ "$RENDER_EXIT" -eq 0 ]; then
    beat done --artifact "$OUTPUT_FILE"
else
    TAIL="$(tail -c 200 "$LOG_FILE" 2>/dev/null | tr '\n' ' ')"
    beat error --detail "$TAIL"
fi

exit "$RENDER_EXIT"
