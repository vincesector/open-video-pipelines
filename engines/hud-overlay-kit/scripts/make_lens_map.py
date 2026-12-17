"""
Generate a displacement (normal) map for a rounded-rect glass lens.

Why not the SVG-gradient maps everyone posts: those ramp linearly across the
WHOLE element, so they shear the entire interior and the result reads as a
smeared image rather than as glass. Real glass is flat in the middle and bends
light only in the bevel near the rim.

This builds the map from the signed distance field of the rounded rect, so:
  - deep interior  -> (128,128) exactly, i.e. zero displacement
  - bevel band     -> displacement along the outward normal, ramped by a lens
                      profile so it accelerates toward the very edge
It is smooth to floating point, which kills the banding/dither noise that the
gradient-stack approach produces.
"""
import sys
import numpy as np
from PIL import Image

W = int(sys.argv[1]) if len(sys.argv) > 1 else 512
H = int(sys.argv[2]) if len(sys.argv) > 2 else 256
R = float(sys.argv[3]) if len(sys.argv) > 3 else H / 2      # corner radius
BEVEL = float(sys.argv[4]) if len(sys.argv) > 4 else H * 0.34  # rim band width
OUT = sys.argv[5] if len(sys.argv) > 5 else "public/lens.png"

ss = 2  # supersample, then box-down. Removes stair-stepping on the corners.
w, h = W * ss, H * ss
r, bev = R * ss, BEVEL * ss

y, x = np.mgrid[0:h, 0:w].astype(np.float64)
cx, cy = (w - 1) / 2.0, (h - 1) / 2.0

# Signed distance to a rounded rectangle. Negative inside.
qx = np.abs(x - cx) - (w / 2.0 - r)
qy = np.abs(y - cy) - (h / 2.0 - r)
qxc, qyc = np.maximum(qx, 0.0), np.maximum(qy, 0.0)
sd = np.sqrt(qxc**2 + qyc**2) + np.minimum(np.maximum(qx, qy), 0.0) - r

# Outward normal = normalised gradient of the SDF.
gy, gx = np.gradient(sd)
mag = np.hypot(gx, gy)
mag[mag < 1e-6] = 1e-6
nx, ny = gx / mag, gy / mag

# Lens profile: 0 in the flat interior, accelerating to 1 at the rim.
t = np.clip((sd + bev) / bev, 0.0, 1.0)
profile = t**2.4
profile[sd > 0] = 0.0          # nothing outside the shape

dx = np.clip(nx * profile, -1, 1)
dy = np.clip(ny * profile, -1, 1)

rgb = np.zeros((h, w, 4), dtype=np.float64)
rgb[..., 0] = 128.0 + 127.0 * dx
rgb[..., 1] = 128.0 + 127.0 * dy
rgb[..., 2] = 128.0
rgb[..., 3] = 255.0
rgb[sd > 0] = [128, 128, 128, 255]   # neutral outside: never displace the surround

img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGBA")
img = img.resize((W, H), Image.LANCZOS)
img.save(OUT)
print(f"wrote {OUT}  {W}x{H} radius={R:.0f} bevel={BEVEL:.0f}")
