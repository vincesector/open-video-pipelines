#!/usr/bin/env bash
# scaffold.sh <project dir or slug> [source.mp4]
# Copies template/ into a new project, writes the merged brand config into it, and records the
# repo root so the project's scripts can find the shared engines (soundkit, matte, qa).
#   <slug>   a bare name goes under paths.projects_dir from the user config
#   brand    remotion/brand.json = `python3 scripts/lib/vp_config.py --json`
#            (falls back to style/house.json if the loader is missing)
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SKILL=$(dirname "$HERE")
REPO=$(cd "$SKILL/../.." && pwd)
[ $# -ge 1 ] || { sed -n 2,8p "$0"; exit 1; }

DEST=$1
case "$DEST" in
  /*|./*|../*|~*) ;;
  *) DEST="$(python3 "$REPO/scripts/lib/vp_config.py" --get paths.projects_dir 2>/dev/null || echo "$HOME/Videos/video-pipelines")/$DEST" ;;
esac
[ ! -e "$DEST" ] || { echo "scaffold: $DEST already exists"; exit 1; }

mkdir -p "$DEST"
cp -R "$SKILL/template/." "$DEST/"
rm -rf "$DEST/remotion/node_modules"
mkdir -p "$DEST/renders" "$DEST/remotion/public"

if [ -f "$REPO/scripts/lib/vp_config.py" ]; then
  python3 "$REPO/scripts/lib/vp_config.py" --json > "$DEST/remotion/brand.json"
else
  cp "$REPO/style/house.json" "$DEST/remotion/brand.json"
fi
# Kit assets (logo, wordmark) are absolute paths in the merged config: copy them into public/brand/
# and point brand.json at the copies so Remotion's staticFile() can load them.
python3 - "$DEST/remotion" <<'PY'
import json, shutil, sys
from pathlib import Path
proj = Path(sys.argv[1]); bj = proj / "brand.json"
cfg = json.loads(bj.read_text())
b = cfg.get("brand", {})
for key in ("logo", "wordmark"):
    v = b.get(key) or ""
    src = Path(v).expanduser()
    if v and src.is_absolute() and src.is_file():
        dst = proj / "public" / "brand" / src.name
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
        b[key] = f"brand/{src.name}"
bj.write_text(json.dumps(cfg, indent=2))
PY
echo "$REPO" > "$DEST/.vp_root"

if [ $# -ge 2 ]; then cp "$2" "$DEST/remotion/public/raw.mp4"; fi
echo "scaffolded $DEST (brand.json written, repo root recorded in .vp_root)"
