"""Find the toolbox repo from a scaffolded project and expose its platform helpers (vp_platform, vp_config).

Order: $VIDEO_PIPELINES, the .vp_root file scaffold writes, then the repo this file sits in (the template itself)."""
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


def repo_root():
    cands = [os.environ.get("VIDEO_PIPELINES")]
    cands += [m.read_text(encoding="utf-8").strip() for m in (Path.cwd() / ".vp_root", HERE.parent / ".vp_root") if m.is_file()]
    cands += [str(p) for p in HERE.parents]
    for c in cands:
        if c and (Path(c) / "scripts" / "lib" / "vp_platform.py").is_file():
            return Path(c)
    sys.exit("cannot find the open-video-pipelines folder. It was moved or deleted after this project was made: "
             "write its new path into the project's .vp_root file.")


ROOT = repo_root()
sys.path.insert(0, str(ROOT / "scripts" / "lib"))
import vp_config  # noqa: E402,F401
import vp_platform  # noqa: E402,F401
