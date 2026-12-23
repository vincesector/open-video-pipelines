"""Robust Video Matting (RVM, ResNet50) on the Mac GPU. The shared person-matte engine.

Every pipeline that mattes a person calls this module (today: the dynamic-edit
`template/scripts/matte_frames.py`). Measured on an M3 Max, 1080x1920:
~40 fps (u2net was 1.0), 1.9 GB peak (u2net 15 GB).

RVM is recurrent: it carries a hidden state from frame to frame, and that state IS the
temporal smoothing. Rules for callers:
  - walk frames strictly in order;
  - `reset()` at every shot change, or the old silhouette ghosts into the new shot. The first
    frame or two after a reset can show faint haze on a desk edge; feeding the first frame
    repeatedly was measured and did not help, so it is not done;
  - discard the first ~15 frames of a window (`WARMUP_FRAMES`), run only to settle the state.

Weights (108 MB) are downloaded once into ~/.cache/rvm/ and checked by size and SHA-256.
The model code is GPL-3.0 and is NOT shipped with this repo: it is imported from an install-time
checkout of https://github.com/PeterL1n/RobustVideoMatting at <paths.venvs>/rvm/RobustVideoMatting,
pinned to RVM_COMMIT (`install.sh` creates it). Output videos are not covered by the GPL.
"""
import hashlib
import os
import sys
import urllib.request
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
import vp_config  # noqa: E402
import vp_platform  # noqa: E402

RVM_REPO = "https://github.com/PeterL1n/RobustVideoMatting"
RVM_COMMIT = "53d74c6826735f01f4406b5ca9075eee27bec094"
RVM_CHECKOUT = vp_config.venvs_dir() / "rvm" / "RobustVideoMatting"


def _load_matting_network():
    """Import `model/` from the install-time checkout under a private package name, so it cannot
    collide with another top-level `model` module."""
    init = RVM_CHECKOUT / "model" / "__init__.py"
    if not init.is_file():
        if vp_platform.IS_WINDOWS:
            raise SystemExit("rvm: person matting is not installed. Run: install-windows.cmd -WithMatting "
                             "(GPL-3.0 code, about 1 GB, CPU only and slow), then retry.")
        raise SystemExit(
            f"rvm: Robust Video Matting is not installed (expected {RVM_CHECKOUT}).\n"
            f"Run ./install.sh (it clones {RVM_REPO} at {RVM_COMMIT[:10]}), then retry.")
    import importlib.util
    spec = importlib.util.spec_from_file_location("rvm_upstream_model", init, submodule_search_locations=[str(init.parent)])
    mod = importlib.util.module_from_spec(spec)
    sys.modules["rvm_upstream_model"] = mod
    spec.loader.exec_module(mod)
    return mod.MattingNetwork


WEIGHTS_URL = "https://github.com/PeterL1n/RobustVideoMatting/releases/download/v1.0.0/rvm_resnet50.pth"
WEIGHTS_SIZE = 107905875
WEIGHTS_SHA256 = "c191a807251164c073dce5fa408e7a816070d539b882b2a3150330a9fec112ce"
CACHE_DIR = Path(os.environ.get("RVM_CACHE", Path.home() / ".cache" / "rvm"))
WEIGHTS_PATH = CACHE_DIR / "rvm_resnet50.pth"

# Frames to run and throw away before a window so the recurrent state has settled.
WARMUP_FRAMES = 15


def _sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def ensure_weights():
    if WEIGHTS_PATH.exists() and WEIGHTS_PATH.stat().st_size == WEIGHTS_SIZE:
        return WEIGHTS_PATH
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    part = WEIGHTS_PATH.with_suffix(".part")
    print(f"rvm: downloading rvm_resnet50.pth (108 MB) to {CACHE_DIR}", file=sys.stderr, flush=True)
    urllib.request.urlretrieve(WEIGHTS_URL, part)
    if part.stat().st_size != WEIGHTS_SIZE or _sha256(part) != WEIGHTS_SHA256:
        part.unlink()
        raise SystemExit("rvm: downloaded weights failed the size/SHA-256 check")
    part.rename(WEIGHTS_PATH)
    return WEIGHTS_PATH


def auto_downsample_ratio(h, w):
    """RVM README: 0.25 for HD/1080x1920, 0.125 for 4K. Official formula 512/max(h,w),
    snapped down to a multiple of 1/16 so 1080p lands on the measured 0.25."""
    r = min(512 / max(h, w), 1.0)
    return r if r >= 1.0 else max(1 / 16, int(r * 16) / 16)


class RVMMatter:
    """Streaming matter. `matte(rgb)` takes an HxWx3 uint8 RGB frame, returns an HxW float32
    alpha in 0..1 and advances the recurrent state."""

    def __init__(self, device=None, downsample_ratio=None):
        self.device = device or ("mps" if torch.backends.mps.is_available() else "cpu")
        self.downsample_ratio = downsample_ratio
        net = _load_matting_network()("resnet50").eval()
        net.load_state_dict(torch.load(ensure_weights(), map_location="cpu"))
        self.net = net.to(self.device)  # fp32: fp16 gave no speedup on MPS
        self.rec = [None] * 4

    def reset(self):
        self.rec = [None] * 4

    @torch.no_grad()
    def matte(self, rgb):
        h, w = rgb.shape[:2]
        ds = self.downsample_ratio or auto_downsample_ratio(h, w)
        x = torch.from_numpy(rgb).to(self.device).permute(2, 0, 1)[None].float() / 255.0
        _, pha, *self.rec = self.net(x, *self.rec, downsample_ratio=ds)
        return pha[0, 0].clamp(0, 1).cpu().numpy().astype(np.float32)
