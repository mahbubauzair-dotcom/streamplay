#!/usr/bin/env python3
"""StreamPlay mark: segment from brand sheet -> RGBA cutout + gradient samples + icon set."""
from PIL import Image, ImageDraw, ImageFilter, ImageOps
import numpy as np
from scipy import ndimage
import os, colorsys

SRC = "/home/z/my-project/upload/streamplay logo.png"
OUT = "/home/z/my-project/public/brand"
os.makedirs(OUT, exist_ok=True)

im = Image.open(SRC).convert("RGB")

# --- 1. generous crop around the big mark ---
box = (385, 95, 625, 375)
crop = im.crop(box)
arr = np.asarray(crop).astype(np.float32) / 255.0
R, G, B = arr[..., 0], arr[..., 1], arr[..., 2]
V = arr.max(axis=2)
mx, mn = arr.max(axis=2), arr.min(axis=2)
S = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)

# mark = not near-black background. Bg V<~0.13; also kill faint red streak glow (low V mid S)
mask = (V > 0.17) & ~((S < 0.35) & (V < 0.30))

# largest connected component = the ribbon
lab, n = ndimage.label(mask)
if n > 1:
    sizes = ndimage.sum(mask, lab, range(1, n + 1))
    mask = lab == (np.argmax(sizes) + 1)

# fill holes (fold shadows inside the ribbon are part of the mark)
mask = ndimage.binary_fill_holes(mask)
# slight erosion+blur for clean anti-aliased edge
mask_s = ndimage.gaussian_filter(mask.astype(np.float32), sigma=1.1)
alpha = np.clip(mask_s * 1.4, 0, 1)

# tight bbox on alpha
ys, xs = np.where(alpha > 0.5)
y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
pad = 3
y0, x0 = max(0, y0 - pad), max(0, x0 - pad)
y1, x1 = min(alpha.shape[0], y1 + pad + 1), min(alpha.shape[1], x1 + pad + 1)

rgba = np.dstack([arr, alpha])
mark = Image.fromarray((rgba[y0:y1, x0:x1] * 255).astype(np.uint8), "RGBA")
print("mark cutout size:", mark.size)
mark.save(f"{OUT}/mark-raw.png")

# 2x lanczos for higher-res master
master = mark.resize((mark.width * 2, mark.height * 2), Image.LANCZOS)
master.save(f"{OUT}/mark-master.png")

# --- 2. sample gradient colors from the ribbon (in source coords) ---
def sample(fx, fy):
    """sample a 5x5 patch average at fractional coords inside the mark bbox"""
    px, py = int(x0 + fx * (x1 - x0)), int(y0 + fy * (y1 - y0))
    patch = arr[py - 2:py + 3, px - 2:px + 3]
    # only bright pixels count
    m = patch.reshape(-1, 3)
    m = m[m.max(axis=1) > 0.25]
    if len(m) == 0:
        return None
    r, g, b = m.mean(axis=0)
    return "#{:02X}{:02X}{:02X}".format(int(r * 255), int(g * 255), int(b * 255))

pts = {
    "top_ribbon_left":  (0.22, 0.12),
    "top_ribbon_right": (0.78, 0.22),
    "left_fold":        (0.10, 0.42),
    "bottom_left_fold": (0.18, 0.78),
    "bottom_right_tip": (0.88, 0.80),
    "center_purple":    (0.58, 0.55),
    "mid_right":        (0.70, 0.50),
}
print("gradient samples:")
for k, (fx, fy) in pts.items():
    print(f"  {k}: {sample(fx, fy)}")

# --- 3. icon tiles: rounded navy square + centered mark ---
NAVY = (16, 23, 34, 255)        # #101722
NAVY_LIGHT = (26, 34, 48, 255)  # subtle inner tile tint

def make_tile(size: int, out: str, radius_ratio=0.225):
    S4 = size * 4  # supersample
    tile = Image.new("RGBA", (S4, S4), (0, 0, 0, 0))
    d = ImageDraw.Draw(tile)
    r = int(S4 * radius_ratio)
    d.rounded_rectangle([0, 0, S4 - 1, S4 - 1], radius=r, fill=NAVY)
    # subtle vertical gradient sheen: lighter top
    grad = Image.new("L", (1, S4))
    for y in range(S4):
        grad.putpixel((0, y), int(28 * (1 - y / S4)))
    grad = grad.resize((S4, S4))
    sheen = Image.new("RGBA", (S4, S4), NAVY_LIGHT)
    tile.paste(sheen, (0, 0), grad)
    # ring stroke
    d.rounded_rectangle([1, 1, S4 - 2, S4 - 2], radius=r - 1, outline=(255, 255, 255, 14), width=max(1, S4 // 300))
    # mark centered at ~66% of tile
    msize = int(S4 * 0.62)
    m = master.resize((msize, int(msize * master.height / master.width)), Image.LANCZOS)
    tile.paste(m, ((S4 - m.width) // 2, (S4 - m.height) // 2), m)
    tile = tile.resize((size, size), Image.LANCZOS)
    tile.save(out)
    print("tile:", out, tile.size)

make_tile(512, f"{OUT}/icon-512.png")
make_tile(192, f"{OUT}/icon-192.png")
make_tile(180, f"{OUT}/apple-touch-icon.png")
make_tile(96,  f"{OUT}/icon-96.png")

# --- 4. favicon.ico (16/32/48) from tile ---
base = Image.open(f"{OUT}/icon-96.png")
base.save(f"{OUT}/favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
print("favicon.ico written")

# --- 5. mark-on-transparent at 96 for small inline uses ---
mark96 = master.resize((96, int(96 * master.height / master.width)), Image.LANCZOS)
mark96.save(f"{OUT}/mark-96.png")
