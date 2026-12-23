#!/usr/bin/env bash
# open-video-pipelines installer. Idempotent: safe to re-run, only does what is still missing.
#
#   ./install.sh                 full install (asks before downloading model weights)
#   ./install.sh --yes           no questions (downloads weights, 6 to 10 GB)
#   ./install.sh --check         verify only (incl. the sync venv and model), change nothing, exit 1 if something is missing
#   ./install.sh --with-syncnet  also install SyncNet (opt-in alternative lip-sync detector, research-only weights)
#   ./install.sh --with-crisper  also fetch CrisperWhisper (verbatim retake detection; check its licence first)
#   ./install.sh --skip-models   skip model weights
#   ./install.sh --skip-node     skip `pnpm install` in the templates and engines
#
# What it does: checks the machine, builds one Python venv per requirements/<name>.txt under the
# configured venvs folder, checks out Robust Video Matting at the pinned commit, pre-downloads model
# weights into the Hugging Face cache, links the skills into ~/.claude/skills and runs `pnpm install`
# in every template and engine.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CHECK=0 YES=0 WITH_SYNCNET=0 WITH_CRISPER=0 SKIP_MODELS=0 SKIP_NODE=0
for arg in "$@"; do
  case "$arg" in
    --check) CHECK=1 ;;
    --yes|-y) YES=1 ;;
    --with-syncnet) WITH_SYNCNET=1 ;;
    --with-crisper) WITH_CRISPER=1 ;;
    --skip-models) SKIP_MODELS=1 ;;
    --skip-node) SKIP_NODE=1 ;;
    -h|--help) sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown option: $arg (try --help)" >&2; exit 2 ;;
  esac
done

PROBLEMS=0
say()  { printf '%s\n' "$*"; }
ok()   { printf 'ok       %s\n' "$*"; }
miss() { printf 'MISSING  %s\n' "$*"; PROBLEMS=$((PROBLEMS + 1)); }
info() { printf 'info     %s\n' "$*"; }
do_it() { [ "$CHECK" -eq 0 ]; }   # true when we may change things

# ---------------------------------------------------------------- 1. machine and tools
say "== Machine and tools"
if [ "$(uname -s)" != "Darwin" ] || [ "$(uname -m)" != "arm64" ]; then
  echo "This toolbox needs macOS on Apple Silicon (arm64): transcription runs on MLX and sync detection" >&2
  echo "uses VideoToolbox. Found $(uname -s) $(uname -m). Stopping." >&2
  echo "On Windows 10 or 11, run install-windows.cmd instead (docs/WINDOWS.md)." >&2
  exit 1
fi
ok "macOS arm64"

for bin in ffmpeg ffprobe; do
  if command -v "$bin" >/dev/null 2>&1; then ok "$bin"; else miss "$bin (brew install ffmpeg)"; fi
done
if command -v ffmpeg >/dev/null 2>&1 && ! ffmpeg -hide_banner -encoders 2>/dev/null | grep -q libx264; then
  miss "ffmpeg without libx264 (brew install ffmpeg)"
fi

if command -v uv >/dev/null 2>&1; then ok "uv"; else miss "uv (brew install uv)"; fi

if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
  if [ "$NODE_MAJOR" = "22" ]; then ok "node $(node -v)"
  elif [ "$NODE_MAJOR" -gt 22 ]; then ok "node $(node -v)"; info "the templates are tested on node 22; if a render fails, switch to node 22 (nvm, fnm or brew install node@22)"
  else miss "node 22 (found $(node -v); use nvm, fnm or brew install node@22)"; fi
else
  miss "node 22 (brew install node@22)"
fi

PNPM=""
if command -v pnpm >/dev/null 2>&1; then PNPM="pnpm"; ok "pnpm $(pnpm -v 2>/dev/null || true)"
elif command -v corepack >/dev/null 2>&1; then PNPM="corepack pnpm"; ok "pnpm through corepack"
else miss "pnpm (corepack ships with node: corepack enable)"; fi

command -v python3 >/dev/null 2>&1 || miss "python3 (only used to read the config; any 3.8+ works)"

# ---------------------------------------------------------------- 2. config
VENVS="$HOME/.local/share/video-pipelines"
if command -v python3 >/dev/null 2>&1; then
  v="$(python3 "$REPO/scripts/lib/vp_config.py" --get paths.venvs 2>/dev/null || true)"
  [ -n "$v" ] && VENVS="${v/#\~/$HOME}"
fi
say
say "== Config: venvs and downloads go under $VENVS"
do_it && mkdir -p "$VENVS/venvs"

# ---------------------------------------------------------------- 3. python venvs
say
say "== Python environments (requirements/*.txt)"
shopt -s nullglob
REQS=("$REPO"/requirements/*.txt)
if [ "${#REQS[@]}" -eq 0 ]; then
  info "no requirements/*.txt found, nothing to build"
fi
for req in ${REQS[@]+"${REQS[@]}"}; do
  name="$(basename "$req" .txt)"
  if [ "$name" = "crisper" ]; then
    # opt-in only: installed with --with-crisper, kept up to date once the marker exists
    if [ "$WITH_CRISPER" -eq 1 ]; then do_it && touch "$VENVS/.with-crisper"
    elif [ ! -f "$VENVS/.with-crisper" ]; then continue; fi
  fi
  case "$name" in windows|whisper-cpu|whisper-gpu) continue ;; esac   # Windows only (install-windows.cmd)
  [ "$name" = "sync" ] && continue   # built by detect_sync_mouth.py --setup (step 3b)
  [ "$name" = "qa" ] && name="mlxaudio"   # beat_grid.py runs in the mlxaudio venv
  venv="$VENVS/venvs/$name"
  # a first line like "# python: 3.11" picks the interpreter, default 3.11
  pyver="$(sed -n 's/^# *python: *\([0-9.]*\).*/\1/p' "$req" | head -1)"; pyver="${pyver:-3.11}"
  stamp="$venv/.requirements.sha256"
  want="$(shasum -a 256 "$req" | cut -d' ' -f1)"
  if [ -x "$venv/bin/python" ] && [ -f "$stamp" ] && [ "$(cat "$stamp")" = "$want" ]; then
    ok "venv $name (python $pyver)"
  elif ! do_it; then
    miss "venv $name (run ./install.sh)"
  elif command -v uv >/dev/null 2>&1; then
    say "build    venv $name (python $pyver)"
    [ -x "$venv/bin/python" ] || uv venv --python "$pyver" "$venv"
    uv pip install --python "$venv/bin/python" -r "$req"
    printf '%s' "$want" > "$stamp"
    ok "venv $name"
  else
    miss "venv $name (needs uv)"
  fi
done

# ---------------------------------------------------------------- 3b. lip-sync detector (default)
say
say "== Lip-sync detector and head tracker (MediaPipe, venv sync + face landmarker model)"
info "dynamic-edit track_head.py also runs in this venv (mediapipe 1.4.0), not in the project venv."
SYNC_PY="$REPO/scripts/obs-edit/detect_sync_mouth.py"
SYNC_VENV_PY="$VENVS/venvs/sync/bin/python"
SYNC_MODEL="$VENVS/models/face_landmarker.task"
if [ -x "$SYNC_VENV_PY" ] && [ -f "$SYNC_MODEL" ]; then
  ok "sync venv and face landmarker model"
elif ! do_it; then
  [ -x "$SYNC_VENV_PY" ] || miss "sync venv (run ./install.sh)"
  [ -f "$SYNC_MODEL" ] || miss "face landmarker model (run ./install.sh)"
elif command -v uv >/dev/null 2>&1; then
  say "build    sync venv and model"
  python3 "$SYNC_PY" --setup
  ok "sync venv and face landmarker model"
else
  miss "sync venv (needs uv)"
fi

# ---------------------------------------------------------------- 4. Robust Video Matting
say
say "== Robust Video Matting (GPL-3.0, fetched, never distributed here)"
RVM_PY="$REPO/scripts/matte/rvm_matte.py"
RVM_COMMIT="$(sed -n 's/^RVM_COMMIT *= *["'"'"']\([0-9a-f]\{40\}\)["'"'"'].*/\1/p' "$RVM_PY" 2>/dev/null | head -1 || true)"
RVM_URL="$(sed -n 's/^RVM_REPO_URL *= *["'"'"']\([^"'"'"']*\)["'"'"'].*/\1/p' "$RVM_PY" 2>/dev/null | head -1 || true)"
RVM_URL="${RVM_URL:-https://github.com/PeterL1n/RobustVideoMatting}"
RVM_DIR="$VENVS/rvm/RobustVideoMatting"
if [ -z "$RVM_COMMIT" ]; then
  miss "RVM_COMMIT constant not found in scripts/matte/rvm_matte.py (cannot pin the checkout)"
elif [ -d "$RVM_DIR/.git" ] && [ "$(git -C "$RVM_DIR" rev-parse HEAD 2>/dev/null)" = "$RVM_COMMIT" ]; then
  ok "RVM at ${RVM_COMMIT:0:10} in $RVM_DIR"
elif ! do_it; then
  miss "RVM checkout at ${RVM_COMMIT:0:10} (run ./install.sh)"
elif command -v git >/dev/null 2>&1; then
  say "fetch    RVM $RVM_URL at ${RVM_COMMIT:0:10}"
  mkdir -p "$(dirname "$RVM_DIR")"
  [ -d "$RVM_DIR/.git" ] || git clone --quiet --no-checkout "$RVM_URL" "$RVM_DIR"
  git -C "$RVM_DIR" fetch --quiet origin "$RVM_COMMIT" 2>/dev/null || git -C "$RVM_DIR" fetch --quiet origin
  git -C "$RVM_DIR" checkout --quiet "$RVM_COMMIT"
  ok "RVM at ${RVM_COMMIT:0:10}"
else
  miss "git (needed to fetch RVM)"
fi
info "RVM weights (108 MB) download on first matte run and are checked by SHA-256"

# ---------------------------------------------------------------- 5. model weights
HF_HUB="${HF_HOME:-$HOME/.cache/huggingface}/hub"
if [ -n "${HF_HUB_CACHE:-}" ]; then HF_HUB="$HF_HUB_CACHE"; fi
hf_cached() {   # hf_cached org/name
  local d="$HF_HUB/models--${1//\//--}/snapshots"
  [ -d "$d" ] && [ -n "$(ls -A "$d" 2>/dev/null)" ]
}
hf_fetch() {    # hf_fetch org/name
  uv run --quiet --with huggingface_hub python -c \
    "import sys; from huggingface_hub import snapshot_download; snapshot_download(sys.argv[1])" "$1"
}

MODELS=(
  "mlx-community/parakeet-tdt-0.6b-v3|2.5 GB|Parakeet, English transcript"
  "mlx-community/whisper-large-v3-turbo|1.6 GB|Whisper large-v3-turbo, other languages"
  "facebook/wav2vec2-base-960h|0.4 GB|wav2vec2, word-edge alignment"
)
{ [ "$WITH_CRISPER" -eq 1 ] || [ -f "$VENVS/.with-crisper" ]; } && MODELS+=("nyralabs/CrisperWhisper2.0_turbo|3 GB|CrisperWhisper (verbatim retake detection)")

say
if [ "$SKIP_MODELS" -eq 1 ]; then
  say "== Model weights: skipped (--skip-models)"
else
  say "== Model weights (Hugging Face cache: $HF_HUB)"
  [ -f "$VENVS/.with-crisper" ] && info "CrisperWhisper: the licence of these weights is not verified here and may forbid commercial use. Read its model card before relying on it."
  TODO=()
  for m in "${MODELS[@]}"; do
    repo="${m%%|*}"; rest="${m#*|}"; size="${rest%%|*}"; what="${rest#*|}"
    if hf_cached "$repo"; then ok "$what ($repo)"; else TODO+=("$m"); fi
  done
  if [ "${#TODO[@]}" -gt 0 ]; then
    if ! do_it; then
      for m in "${TODO[@]}"; do miss "weights ${m%%|*}"; done
    elif ! command -v uv >/dev/null 2>&1; then
      miss "uv (needed to download weights)"
    else
      say "These downloads are about to run:"
      for m in "${TODO[@]}"; do rest="${m#*|}"; printf '  %-48s %s\n' "${m%%|*}" "${rest%%|*}"; done
      go=1
      if [ "$YES" -eq 0 ]; then
        printf 'Download now? [y/N] '; read -r a || a=""; case "$a" in y|Y|yes) ;; *) go=0 ;; esac
      fi
      if [ "$go" -eq 1 ]; then
        for m in "${TODO[@]}"; do say "fetch    ${m%%|*}"; hf_fetch "${m%%|*}"; ok "${m%%|*}"; done
      else
        info "skipped. Weights download on first use instead."
      fi
    fi
  fi
fi

# ---------------------------------------------------------------- 6. SyncNet (opt-in)
if [ "$WITH_SYNCNET" -eq 1 ]; then
  say
  say "== SyncNet (opt-in)"
  info "The default sync detector is the MediaPipe mouth one (step 3b). SyncNet is the opt-in alternative: autocut --sync-engine syncnet."
  info "SyncNet and S3FD weights are RESEARCH-USE ONLY and come from a third-party mirror. Do not use them in commercial work."
  if ! do_it; then
    [ -x "$VENVS/syncnet/venv/bin/python" ] && ok "syncnet venv" || miss "syncnet (run ./install.sh --with-syncnet)"
  else
    bash "$REPO/scripts/obs-edit/setup_syncnet.sh"
  fi
fi

# ---------------------------------------------------------------- 7. skills
say
say "== Skills -> ~/.claude/skills"
SKILLS=(autocut dynamic-edit video-editor raw-edit frame-by-frame-animation critic-loop)
DEST="$HOME/.claude/skills"
do_it && mkdir -p "$DEST"
for name in "${SKILLS[@]}"; do
  d="$REPO/skills/$name"
  [ -f "$d/SKILL.md" ] || { info "skill $name is not in this checkout, skipped"; continue; }
  target="$DEST/$name"
  if [ -L "$target" ]; then
    if [ "$(readlink "$target")" = "$d" ]; then ok "$name"
    elif do_it; then say "relink   $name (was -> $(readlink "$target"))"; ln -sfn "$d" "$target"
    else miss "$name links elsewhere ($(readlink "$target"))"; fi
  elif [ -e "$target" ]; then
    info "SKIP $name: a real folder exists at $target. Move it away and re-run."
  elif do_it; then ln -s "$d" "$target"; say "linked   $name"
  else miss "$name not linked (run ./install.sh)"; fi
done

# ---------------------------------------------------------------- 8. node projects
say
if [ "$SKIP_NODE" -eq 1 ]; then
  say "== Templates and engines: pnpm install skipped (--skip-node)"
else
  say "== Templates and engines (pnpm install)"
  for pj in "$REPO"/skills/*/template/remotion/package.json "$REPO"/skills/*/templates/remotion/package.json \
            "$REPO"/engines/*/package.json "$REPO"/tools/edvid/package.json; do
    dir="$(dirname "$pj")"; rel="${dir#"$REPO"/}"
    if [ -d "$dir/node_modules" ]; then ok "$rel"
    elif ! do_it; then miss "$rel (node_modules not installed)"
    elif [ -z "$PNPM" ]; then miss "$rel (no pnpm)"
    else say "install  $rel"
      if (cd "$dir" && $PNPM install); then ok "$rel"; else miss "$rel (pnpm install failed, see the output above)"; fi
    fi
  done
  info "The first Remotion render downloads Chrome Headless Shell (about 100 MB) and fonts from Google Fonts."
fi

# ---------------------------------------------------------------- summary
say
if [ "$PROBLEMS" -eq 0 ]; then
  say "All good."
else
  say "$PROBLEMS item(s) missing."
  [ "$CHECK" -eq 1 ] && say "Run ./install.sh to fix what it can, install the tools it names yourself."
  [ "$CHECK" -eq 1 ] && exit 1
fi
say "Image generation for assets and thumbnails needs the codex CLI signed in (optional, not checked here)."
