#!/usr/bin/env python3
"""Optimize the owner-supplied hero slider #7 art (live news press scene) into public/hero/.

Follows the conventions of scripts/optimize_hero_assets.py:
  - landscape hero -> max 1920w, q80, progressive JPEG
  - thumb          -> 4:5 crop, 200x250, q78, biased up (faces) / toward subject
"""
from PIL import Image
import os

SRC = "upload/hero slider 7.png"
OUT = "public/hero"
os.makedirs(OUT, exist_ok=True)

im = Image.open(SRC).convert("RGB")
print("source:", im.size)

# --- hero: 1916x821 is within the 1920w budget; encode only ---
hero = im
if hero.width > 1920:
    hero = im.resize((1920, round(im.height * 1920 / im.width)), Image.LANCZOS)
p = os.path.join(OUT, "live-news.jpg")
hero.save(p, "JPEG", quality=80, optimize=True, progressive=True)
print(f"{p}  {hero.size[0]}x{hero.size[1]}  {os.path.getsize(p)//1024}KB")

# --- thumb: 4:5 portrait crop centered on the interviewee (subject ~61% x) ---
tw, th = round(im.height * 4 / 5), im.height          # 657x821 for this source
cx = round(im.width * 0.61)                            # subject centre
left = max(0, min(im.width - tw, cx - tw // 2))
top = 0                                                # full height; faces sit high in frame
thumb = im.crop((left, top, left + tw, top + th)).resize((200, 250), Image.LANCZOS)
p = os.path.join(OUT, "live-news-t.jpg")
thumb.save(p, "JPEG", quality=78, optimize=True, progressive=True)
print(f"{p}  {thumb.size[0]}x{thumb.size[1]}  {os.path.getsize(p)//1024}KB")
