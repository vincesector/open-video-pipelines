"""Generate the neutral demo backdrop public/plate.png (1080x1920).

A dark vertical gradient (house base to panel), a soft accent-tinted light
falloff and fine grain. No person, no text, no logo. Colours come from
style/house.json at the repo root.

Run: python3 scripts/make_plate.py
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image

W, H = 1080, 1920
here = Path(__file__).resolve().parent
house = json.loads((here.parents[2] / "style" / "house.json").read_text())["colors"]


def rgb(hex_):
    h = hex_.lstrip("#")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float32)


base, panel, accent = rgb(house["base"]), rgb(house["panel"]), rgb(house["accent"])

yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
t = (yy / (H - 1))[..., None]
img = base * (1 - t) + panel * t

# soft light falloff, upper right of centre
d = np.sqrt(((xx - W * 0.68) / (W * 0.75)) ** 2 + ((yy - H * 0.30) / (H * 0.42)) ** 2)
light = np.clip(1 - d, 0, 1) ** 2.2
img += light[..., None] * (accent * 0.20)

# vignette
v = np.sqrt(((xx - W / 2) / (W * 0.8)) ** 2 + ((yy - H / 2) / (H * 0.8)) ** 2)
img *= (1 - 0.35 * np.clip(v, 0, 1) ** 2)[..., None]

# fine grain
rng = np.random.default_rng(7)
img += rng.normal(0, 2.2, (H, W, 1)).astype(np.float32)

Image.fromarray(np.clip(img, 0, 255).astype(np.uint8), "RGB").save(
    here.parent / "public" / "plate.png", optimize=True
)
