#!/usr/bin/env python3
"""Parse the Web Series reference HTML: report structure and extract embedded hero images.

- Finds all <figure class="hero-slide ..."> blocks with crop CSS vars + data-title
- Decodes base64 images, applies the crop (art-width/height/left/top percentages)
  so captured website chrome (white headers, buttons, scrollbars) is removed
- Saves raw + cropped images to /home/z/my-project/tool-results/webseries-parse/
"""
import base64
import html as html_mod
import os
import re

SRC = "/home/z/my-project/upload/StreamPlay-Web-Series (1).html"
OUT = "/home/z/my-project/tool-results/webseries-parse"
os.makedirs(OUT, exist_ok=True)

raw = open(SRC, encoding="utf-8").read()
print(f"file size: {len(raw)/1024:.0f} KB")

# --- slide extraction ---
slide_re = re.compile(
    r'<figure class="hero-slide[^"]*"[^>]*style="([^"]*)"[^>]*data-title="([^"]*)"[^>]*>'
    r'<img src="data:image/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)"',
    re.S,
)
slides = slide_re.findall(raw)
print(f"hero slides found: {len(slides)}")

def parse_style(s):
    out = {}
    s = html_mod.unescape(s)
    for kv in s.split(";"):
        if ":" in kv:
            k, v = kv.split(":", 1)
            out[k.strip()] = v.strip()
    return out

for i, (style, title, fmt, b64) in enumerate(slides, 1):
    st = parse_style(style)
    data = base64.b64decode(b64)
    raw_path = f"{OUT}/slide-{i}-raw.{ 'png' if fmt=='png' else fmt }"
    open(raw_path, "wb").write(data)

    def pct(name, default=0.0):
        v = st.get(f"--art-{name}", "")
        if v.endswith("%"):
            try:
                return float(v[:-1])
            except ValueError:
                return default
        return default

    ratio = st.get("--art-ratio", "")
    w_pct, h_pct = pct("width", 100.0), pct("height", 100.0)
    l_pct, t_pct = pct("left", 0.0), pct("top", 0.0)
    print(
        f"slide {i}: title={title!r} fmt={fmt} raw={len(data)/1024:.0f}KB "
        f"ratio={ratio} w={w_pct}% h={h_pct}% left={l_pct}% top={t_pct}%"
    )

    # crop with PIL (fallback to raw bytes if PIL missing)
    try:
        from PIL import Image
        import io

        im = Image.open(io.BytesIO(data))
        W, H = im.size
        box = (
            round(W * l_pct / 100),
            round(H * t_pct / 100),
            round(W * (l_pct + w_pct) / 100),
            round(H * (t_pct + h_pct) / 100),
        )
        box = (
            max(0, min(box[0], W)),
            max(0, min(box[1], H)),
            max(0, min(box[2], W)),
            max(0, min(box[3], H)),
        )
        cropped = im.crop(box)
        crop_path = f"{OUT}/slide-{i}-cropped.png"
        cropped.save(crop_path)
        print(f"          raw {W}x{H} -> crop box {box} -> {cropped.size[0]}x{cropped.size[1]}")
    except Exception as e:  # noqa: BLE001
        print(f"          PIL crop failed: {e}")

# --- structural overview (text only, strip base64) ---
txt = re.sub(r'data:image/[a-z]+;base64,[A-Za-z0-9+/=]+', 'BASE64_IMG', raw)
print("\n--- headings/copy ---")
for pat, label in [
    (r"<title>(.*?)</title>", "title"),
    (r'<h1[^>]*id="series-heading"[^>]*>(.*?)</h1>', "h1"),
    (r'class="eyebrow">([^<]+)<', "eyebrow"),
    (r'id="hero-position"[^>]*>([^<]+)<', "hero-position"),
    (r'<span id="hero-[^"]*"[^>]*>([^<]+)<', "hero-el"),
    (r'class="feature-bottom[^"]*">(.*?)</div>', "feature-bottom"),
    (r'class="heading">(.*?)</div>', "heading"),
    (r'class="notice">(.*?)</div>', "notice"),
]:
    for m in re.findall(pat, txt, re.S)[:4]:
        clean = re.sub(r"<[^>]+>", " | ", m)
        clean = re.sub(r"\s+", " ", clean).strip()
        print(f"{label}: {clean[:220]}")

print("\n--- buttons/labels ---")
for m in re.findall(r'<button[^>]*>(.*?)</button>', txt)[:40]:
    clean = re.sub(r"<[^>]+>", " ", m)
    clean = re.sub(r"\s+", " ", clean).strip()
    if clean:
        print(f"  btn: {clean[:90]}")

print("\n--- selects ---")
for m in re.findall(r'<select[^>]*>(.*?)</select>', txt, re.S)[:6]:
    opts = re.findall(r'<option[^>]*>([^<]*)</option>', m)
    print(f"  select options ({len(opts)}): {opts[:8]}")

print("\n--- section h2s ---")
for m in re.findall(r"<h2[^>]*>(.*?)</h2>", txt, re.S)[:12]:
    print(f"  h2: {re.sub(chr(60)+'[^>]+'+chr(62), ' ', m).strip()[:110]}")

print("\n--- script fetch endpoints ---")
for m in sorted(set(re.findall(r'fetch\(([^)]{5,80})\)', txt))):
    print(f"  fetch: {m[:100]}")

print("\n--- season/episode mentions ---")
for m in re.findall(r"[Ss]eason[^<>\"]{0,80}", txt)[:15]:
    print(f"  {m[:100]}")
