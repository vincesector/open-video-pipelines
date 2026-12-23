#!/usr/bin/env python3
"""scaffold.py <project dir or slug> [source.mp4]

Copies template/ into a new project, writes the merged brand config into it, and records the
repo root so the project's scripts can find the shared engines (soundkit, matte, qa).
  <slug>   a bare name goes under paths.projects_dir from the user config
  brand    remotion/brand.json = the merged config (`python3 scripts/lib/vp_config.py --json`)
"""
import json
import re
import shutil
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parents[1]
REPO = SKILL.parents[1]
sys.path.insert(0, str(REPO / "scripts" / "lib"))
import vp_config  # noqa: E402


def main():
    if len(sys.argv) < 2 or sys.argv[1] in ("-h", "--help"):
        sys.exit(__doc__)
    name = sys.argv[1]
    dest = Path(name).expanduser()
    if not dest.is_absolute() and not re.match(r"\.{1,2}[\\/]", name):
        dest = Path(vp_config.get("paths.projects_dir")) / name
    if dest.exists():
        sys.exit(f"scaffold: {dest} already exists")

    shutil.copytree(SKILL / "template", dest, ignore=shutil.ignore_patterns("node_modules", "__pycache__"))
    (dest / "renders").mkdir(exist_ok=True)
    public = dest / "remotion" / "public"
    public.mkdir(exist_ok=True)

    # Kit assets (logo, wordmark) are absolute paths in the merged config: copy them into public/brand/
    # and point brand.json at the copies so Remotion's staticFile() can load them.
    cfg = vp_config.load()
    brand = cfg.get("brand", {})
    for key in ("logo", "wordmark"):
        v = brand.get(key) or ""
        src = Path(v).expanduser()
        if v and src.is_absolute() and src.is_file():
            (public / "brand").mkdir(exist_ok=True)
            shutil.copy2(src, public / "brand" / src.name)
            brand[key] = f"brand/{src.name}"
    (dest / "remotion" / "brand.json").write_text(json.dumps(cfg, indent=2), encoding="utf-8")
    (dest / ".vp_root").write_text(f"{REPO}\n", encoding="utf-8")

    if len(sys.argv) > 2:
        shutil.copy(sys.argv[2], public / "raw.mp4")
    print(f"scaffolded {dest} (brand.json written, repo root recorded in .vp_root)")


if __name__ == "__main__":
    main()
