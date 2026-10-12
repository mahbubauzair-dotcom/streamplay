#!/usr/bin/env python3
"""Optimize StreamPlay homepage design assets into public/hero/.

Heroes: landscape -> 1920w q80 progressive; portrait (drishyam/kohrra) -> 1100w q82.
Thumbs: 4:5 center crop, 200x250 q78 (rendered at 44x55 css px, 2x-4x headroom).
"""
from PIL import Image
import os

SRC = "upload/pkg/StreamPlay-GLM53-Package/assets"
OUT = "public/hero"
os.makedirs(OUT, exist_ok=True)

# name -> (source file, max width, quality, portrait)
HEROES = {
    "cricket":    ("cricket-hero.jpg",    1920, 80, False),
    "drishyam":   ("drishyam-hero.jpg",   1100, 82, True),   # 3072x4096 portrait artwork
    "bridgerton": ("bridgerton-hero.jpg", 1200, 82, False),  # source max width 1200
    "hoppers":    ("hoppers-hero.jpg",    1920, 80, False),
    "kohrra":     ("kohrra-poster.jpg",   1080, 82, True),   # only portrait art available
    "hailmary":   ("hailmary-hero.jpg",   1920, 80, False),
}

# thumb source: prefer real posters; fall back to hero crop
THUMBS = {
    "cricket":    "cricket-hero.jpg",
    "drishyam":   "drishyam-poster.jpg",
    "bridgerton": "bridgerton-hero.jpg",
    "hoppers":    "hoppers-poster.jpg",
    "kohrra":     "kohrra-poster.jpg",
    "hailmary":   "hailmary-poster.jpg",
}

def save(im, path, q):
    im.save(path, "JPEG", quality=q, optimize=True, progressive=True)
    print(f"{path:34s} {im.size[0]}x{im.size[1]}  {os.path.getsize(path)//1024}KB")

for name, (src, maxw, q, portrait) in HEROES.items():
    im = Image.open(os.path.join(SRC, src)).convert("RGB")
    if im.width > maxw:
        im = im.resize((maxw, round(im.height * maxw / im.width)), Image.LANCZOS)
    save(im, os.path.join(OUT, f"{name}.jpg"), q)

for name, src in THUMBS.items():
    im = Image.open(os.path.join(SRC, src)).convert("RGB")
    # center-crop to 4:5
    tw, th = im.width, round(im.width * 5 / 4)
    if th > im.height:
        th = im.height
        tw = round(im.height * 4 / 5)
    left = (im.width - tw) // 2
    top = max(0, round((im.height - th) * 0.24))  # bias slightly above center (faces)
    im = im.crop((left, top, left + tw, top + th)).resize((200, 250), Image.LANCZOS)
    save(im, os.path.join(OUT, f"{name}-t.jpg"), 78)

total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
print(f"\nTOTAL: {total//1024}KB in {OUT}/")
