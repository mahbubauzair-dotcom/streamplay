#!/usr/bin/env python3
"""StreamPlay OG image (1200x630) — navy stage, red light streaks, brand lockup."""
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import os

OUT = "/home/z/my-project/public/brand"
FONT_BOLD = "/home/z/my-project/src/fonts/Poppins-Bold.ttf"
FONT_SEMI = "/home/z/my-project/src/fonts/Poppins-SemiBold.ttf"

W, H = 1200, 630

# ---------- stage background: vertical navy gradient ----------
img = Image.new("RGB", (W, H))
top, bottom = (11, 15, 23), (18, 26, 40)  # #0B0F17 -> #121A28
px = img.load()
for y in range(H):
    t = y / H
    r = int(top[0] + (bottom[0] - top[0]) * t)
    g = int(top[1] + (bottom[1] - top[1]) * t)
    b = int(top[2] + (bottom[2] - top[2]) * t)
    for x in range(W):
        px[x, y] = (r, g, b)

# ---------- diagonal light streaks (like the brand sheet) ----------
streaks = Image.new("RGB", (W, H), (0, 0, 0))
sd = ImageDraw.Draw(streaks)
def streak(x0, y0, length, thick, color):
    """draw a rotated bar as a polygon"""
    import math
    ang = math.radians(-28)
    dx, dy = math.cos(ang), math.sin(ang)
    nx, ny = -dy, dx
    hw = thick / 2
    pts = [
        (x0 - nx * hw, y0 - ny * hw),
        (x0 + dx * length - nx * hw, y0 + dy * length - ny * hw),
        (x0 + dx * length + nx * hw, y0 + dy * length + ny * hw),
        (x0 + nx * hw, y0 + ny * hw),
    ]
    sd.polygon(pts, fill=color)

streak(-100, 210, 900, 90, (110, 5, 24))     # deep red, upper left
streak(500, -60, 1000, 130, (128, 6, 28))    # deep red, top right
streak(760, 40, 700, 40, (190, 14, 44))      # brighter core streak
streak(-60, 620, 700, 70, (70, 2, 16))       # bottom faint
streaks = streaks.filter(ImageFilter.GaussianBlur(34))
img = Image.blend(img, streaks, 0.55)

d = ImageDraw.Draw(img)

# ---------- icon tile ----------
tile = Image.open(f"{OUT}/icon-512.png").convert("RGBA")
TS = 240
tile = tile.resize((TS, TS), Image.LANCZOS)
# soft shadow behind tile
sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
shd = ImageDraw.Draw(sh)
shd.rounded_rectangle([96, H // 2 - TS // 2 + 18, 96 + TS, H // 2 + TS // 2 + 18], radius=56, fill=(0, 0, 0, 150))
sh = sh.filter(ImageFilter.GaussianBlur(22))
img.paste(sh.convert("RGB"), (0, 0))
img.paste(tile, (96, H // 2 - TS // 2), tile)

# ---------- wordmark ----------
f_word = ImageFont.truetype(FONT_BOLD, 108)
f_tag = ImageFont.truetype(FONT_SEMI, 26)
f_small = ImageFont.truetype(FONT_SEMI, 22)

X_TEXT = 96 + TS + 64
# measure widths
w_stream = d.textlength("Stream", font=f_word)
w_play = d.textlength("Play", font=f_word)
total = w_stream + w_play
BASE_Y = H // 2 - 88
# "Stream" in white
d.text((X_TEXT, BASE_Y), "Stream", font=f_word, fill=(247, 247, 248))
# "Play" in brand gradient (drawn as horizontal gradient clipped to text)
play_x = X_TEXT + w_stream
mask = Image.new("L", (int(w_play) + 8, 160), 0)
md = ImageDraw.Draw(mask)
md.text((4, 0), "Play", font=f_word, fill=255)
grad = Image.new("RGB", (mask.width, mask.height))
gp = grad.load()
c0, c1 = (255, 77, 109), (194, 4, 66)  # FF4D6D -> C20442
for x in range(grad.width):
    t = x / grad.width
    r = int(c0[0] + (c1[0] - c0[0]) * t)
    g = int(c0[1] + (c1[1] - c0[1]) * t)
    b = int(c0[2] + (c1[2] - c0[2]) * t)
    for y in range(grad.height):
        gp[x, y] = (r, g, b)
img.paste(grad, (int(play_x) - 4, BASE_Y - 10), mask)
d = ImageDraw.Draw(img)

# ---------- tagline with wide tracking ----------
def tracked(draw, xy, text, font, fill, tracking):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=font, fill=fill)
        x += draw.textlength(ch, font=font) + tracking
    return x

TAG_Y = BASE_Y + 138
tracked(d, (X_TEXT + 4, TAG_Y), "WATCH", f_tag, (206, 203, 212), 14)
dot_x = X_TEXT + 4 + d.textlength("WATCH", font=f_tag) + 14 * 4 + 26
d.ellipse([dot_x, TAG_Y + 14, dot_x + 5, TAG_Y + 19], fill=(206, 203, 212))
x2 = dot_x + 24
tracked(d, (x2, TAG_Y), "EXPLORE", f_tag, (206, 203, 212), 14)
dot_x2 = x2 + d.textlength("EXPLORE", font=f_tag) + 14 * 6 + 26
d.ellipse([dot_x2, TAG_Y + 14, dot_x2 + 5, TAG_Y + 19], fill=(206, 203, 212))
x3 = dot_x2 + 24
tracked(d, (x3, TAG_Y), "ENJOY", f_tag, (206, 203, 212), 14)

# ---------- sub copy ----------
sub_y = TAG_Y + 74
d.text((X_TEXT + 4, sub_y), "10,000+ free live channels from around the world", font=f_small, fill=(150, 156, 170))
d.text((X_TEXT + 4, sub_y + 34), "Powered by the iptv-org & Free-TV open catalogs", font=f_small, fill=(110, 116, 130))

# ---------- grain ----------
import random
noise = Image.effect_noise((W, H), 14).convert("L")
noise_rgb = Image.merge("RGB", (noise, noise, noise))
img = Image.blend(img, noise_rgb, 0.035)

img.save(f"{OUT}/og.png", optimize=True)
img.convert("RGB").save(f"{OUT}/og.jpg", quality=90, optimize=True)
print("OG image written:", f"{OUT}/og.jpg", os.path.getsize(f'{OUT}/og.jpg') // 1024, "KB")
