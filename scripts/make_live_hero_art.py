#!/usr/bin/env python3
"""Generate the Live-TV hero slide artwork (branded gradient, no external photo).

Design language matches the approved StreamPlay look: #0b0f17 navy-black base,
#E5093A red glow, subtle diagonal texture. Typography lives in the app overlay,
so the bitmap stays clean. Outputs:
  public/hero/live-tv.jpg     1920x1080
  public/hero/live-tv-t.jpg   200x250 (4:5 carousel thumb)
"""
from PIL import Image, ImageDraw, ImageFilter
import math

W, H = 1920, 1080
BASE = (11, 15, 23)        # #0b0f17
RED = (229, 9, 58)         # #E5093A
RED_HOT = (255, 77, 109)   # #FF4D6D

img = Image.new("RGB", (W, H), BASE)
px = img.load()

# radial red glow anchored right-of-centre (mirrors the photo slides' composition)
cx, cy, maxr = int(W * 0.72), int(H * 0.45), int(W * 0.55)
for y in range(H):
    for x in range(0, W, 1):
        d = math.hypot(x - cx, y - cy) / maxr
        if d < 1.0:
            t = (1.0 - d) ** 2.2
            r = int(BASE[0] + (RED[0] - BASE[0]) * t * 0.85)
            g = int(BASE[1] + (RED[1] - BASE[1]) * t * 0.85)
            b = int(BASE[2] + (RED[2] - BASE[2]) * t * 0.85)
            px[x, y] = (r, g, b)

# subtle diagonal streaks (broadcast static feel)
streaks = Image.new("L", (W, H), 0)
sd = ImageDraw.Draw(streaks)
for i in range(-H, W, 46):
    sd.line([(i, H), (i + H, 0)], fill=22, width=2)
streaks = streaks.filter(ImageFilter.GaussianBlur(1.2))
img = Image.composite(Image.new("RGB", (W, H), RED_HOT), img, streaks.point(lambda v: v // 6))

# soft vignette to keep the left overlay area readable
vig = Image.new("L", (W, H), 0)
vd = ImageDraw.Draw(vig)
vd.ellipse([-W * 0.25, -H * 0.35, W * 0.95, H * 1.35], fill=255)
vig = vig.filter(ImageFilter.GaussianBlur(220))
img = Image.composite(img, Image.new("RGB", (W, H), (6, 8, 13)), vig)

img.save("public/hero/live-tv.jpg", quality=84, optimize=True, progressive=True)

# 4:5 thumbnail
tw, th = 200, 250
thumb = img.resize((tw, th), Image.LANCZOS)
thumb.save("public/hero/live-tv-t.jpg", quality=84, optimize=True)
print("wrote public/hero/live-tv.jpg + live-tv-t.jpg")
