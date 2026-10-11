#!/usr/bin/env python3
"""StreamPlay brand asset extraction — probe & crop candidates from the brand sheet."""
from PIL import Image
import os

SRC = "/home/z/my-project/upload/streamplay logo.png"
OUT = "/home/z/my-project/scripts/brand_probe"
os.makedirs(OUT, exist_ok=True)

im = Image.open(SRC).convert("RGB")
W, H = im.size
print(f"sheet size: {W}x{H}")

# Candidate crop boxes (x0, y0, x1, y1) estimated from the rendered sheet.
candidates = {
    "big_mark":     (0.225, 0.12, 0.34, 0.38),   # large ribbon S left of big wordmark
    "big_lockup":   (0.20, 0.10, 0.80, 0.40),   # full horizontal logo top
    "icon_only":    (0.28, 0.51, 0.38, 0.70),   # icon-only cell mark
    "app_icon":     (0.40, 0.50, 0.50, 0.70),   # app icon tile
    "mobile_icon":  (0.51, 0.53, 0.58, 0.68),   # mobile icon tile
    "favicon_tile": (0.60, 0.54, 0.67, 0.67),   # favicon tile
    "pwa_tile":     (0.67, 0.53, 0.74, 0.68),   # pwa tile
    "dark_version": (0.77, 0.52, 0.99, 0.70),   # dark background horizontal
}

for name, (fx0, fy0, fx1, fy1) in candidates.items():
    box = (int(fx0 * W), int(fy0 * H), int(fx1 * W), int(fy1 * H))
    crop = im.crop(box)
    # upscale small crops 4x for inspection
    scale = 4 if crop.width < 200 else 2
    up = crop.resize((crop.width * scale, crop.height * scale), Image.LANCZOS)
    up.save(f"{OUT}/{name}.png")
    print(f"{name}: box={box} size={crop.size} -> saved x{scale}")

# HSV stats of a dark background patch vs mark patch (for segmentation thresholds)
import colorsys
def patch_stats(box):
    c = im.crop(box)
    px = list(c.getdata())
    vs = [colorsys.rgb_to_hsv(r/255, g/255, b/255) for r, g, b in px]
    v = sorted(v for _, _, v in vs)
    s = sorted(s for _, s, _ in vs)
    n = len(v)
    return f"V p10={v[n//10]:.3f} p50={v[n//2]:.3f} p90={v[n*9//10]:.3f} | S p50={s[n//2]:.3f} p90={s[n*9//10]:.3f}"

print("bg patch (top-left corner):", patch_stats((int(0.02*W), int(0.02*H), int(0.10*W), int(0.10*H))))
print("mark patch (big_mark):     ", patch_stats((int(0.24*W), int(0.16*H), int(0.31*W), int(0.34*H))))
