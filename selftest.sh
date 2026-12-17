#!/usr/bin/env bash
# selftest.sh: render a 5 s house-look composition end to end and check the delivery format.
# No ML models, no network except Google Fonts on the first render. Output stills: selftest-out/
set -uo pipefail
REPO=$(cd "$(dirname "$0")" && pwd)
OUT="${SELFTEST_OUT:-$REPO/selftest-out}"
FAILS=()
fail() { FAILS+=("$1"); }
die() { echo "FAIL: $1"; exit 1; }

command -v node >/dev/null || die "node not found"
command -v ffmpeg >/dev/null || die "ffmpeg not found"
command -v ffprobe >/dev/null || die "ffprobe not found"
if command -v pnpm >/dev/null; then PNPM=(pnpm)
elif command -v corepack >/dev/null; then PNPM=(corepack pnpm)
else die "pnpm not found (install pnpm or enable corepack)"; fi

WORK=$(mktemp -d "${TMPDIR:-/tmp}/vp-selftest.XXXXXX")
trap '[ -n "${KEEP:-}" ] || rm -rf "$WORK"' EXIT
rm -rf "$OUT"; mkdir -p "$OUT"

# Scaffold with the merged config. VIDEO_PIPELINES_CONFIG is respected, so
# `VIDEO_PIPELINES_CONFIG=/path/empty.json ./selftest.sh` tests the house default.
echo "[1/4] scaffold"
"$REPO/skills/dynamic-edit/scripts/scaffold.sh" "$WORK/project" >"$WORK/scaffold.log" 2>&1 || { cat "$WORK/scaffold.log"; die "scaffold failed"; }

echo "[2/4] install"
# pnpm 10+ refuses to finish an install with unapproved build scripts (esbuild); approve it up front.
[ -f "$WORK/project/remotion/pnpm-workspace.yaml" ] || printf 'allowBuilds:\n  esbuild: true\n' > "$WORK/project/remotion/pnpm-workspace.yaml"
( cd "$WORK/project/remotion" && "${PNPM[@]}" install --silent >"$WORK/install.log" 2>&1 ) || { tail -20 "$WORK/install.log"; die "pnpm install failed"; }

echo "[3/4] render"
( cd "$WORK/project/remotion" && "${PNPM[@]}" exec remotion render src/selftest/index.ts Selftest "$WORK/raw.mp4" --codec=h264 --crf=18 --concurrency=4 >"$WORK/render.log" 2>&1 ) || { tail -30 "$WORK/render.log"; die "remotion render failed"; }

echo "[4/4] export and check"
# House delivery conversion: deliver yuv420p, bt709, tv range. Scale from full range only when the render
# says it is full range; scaling a tv-range render again lifts the blacks and dims the whites.
RR=$(ffprobe -v error -select_streams v:0 -show_entries stream=color_range -of default=nw=1:nk=1 "$WORK/raw.mp4")
case "$RR" in pc|jpeg|full) IN_RANGE=full ;; *) IN_RANGE=tv ;; esac
ffmpeg -v error -y -i "$WORK/raw.mp4" \
  -vf "scale=in_range=$IN_RANGE:in_color_matrix=bt709:out_range=tv:out_color_matrix=bt709,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709" \
  -c:v libx264 -crf 18 -preset medium -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -movflags +faststart "$OUT/selftest.mp4" || die "ffmpeg export failed"

probe() { ffprobe -v error -count_frames -select_streams v:0 -show_entries "stream=$1" -of default=nw=1:nk=1 "$OUT/selftest.mp4"; }
[ "$(probe codec_name)" = h264 ] || fail "codec is $(probe codec_name), want h264"
[ "$(probe pix_fmt)" = yuv420p ] || fail "pix_fmt is $(probe pix_fmt), want yuv420p"
[ "$(probe color_space)" = bt709 ] || fail "color_space is $(probe color_space), want bt709"
[ "$(probe color_transfer)" = bt709 ] || fail "color_transfer is $(probe color_transfer), want bt709"
[ "$(probe color_primaries)" = bt709 ] || fail "color_primaries is $(probe color_primaries), want bt709"
[ "$(probe color_range)" = tv ] || fail "color_range is $(probe color_range), want tv"
[ "$(probe nb_read_frames)" = 150 ] || fail "frames is $(probe nb_read_frames), want 150"
[ "$(probe width)x$(probe height)" = 1920x1080 ] || fail "size is $(probe width)x$(probe height), want 1920x1080"

for t in 0 2.2 4.5; do
  ffmpeg -v error -y -ss "$t" -i "$OUT/selftest.mp4" -frames:v 1 "$OUT/still_${t}s.png" || fail "could not grab still at ${t}s"
done

if [ ${#FAILS[@]} -eq 0 ]; then
  echo "PASS: selftest.mp4 and 3 stills in $OUT"
  exit 0
fi
echo "FAIL:"; printf '  - %s\n' "${FAILS[@]}"
exit 1
