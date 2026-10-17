#!/usr/bin/env python3
"""Inspect Web Series reference HTML structure (no base64) + zeo.db series reality."""
import re
import sqlite3

SRC = "/home/z/my-project/upload/StreamPlay-Web-Series (1).html"
txt = open(SRC, encoding="utf-8").read()
body = txt[txt.find("<body"):]
body = re.sub(r'data:image/[a-z]+;base64,[A-Za-z0-9+/=]+', 'IMG', body)

print("=== BODY (tags stripped to structure) ===")
# print a readable outline: strip attributes except class/id/aria/style-lite
body2 = re.sub(r'<(script|style)\b.*?</\1>', '', body, flags=re.S)
body2 = re.sub(r'style="[^"]*"', 'style="…"', body2)
body2 = re.sub(r'\s+', ' ', body2)
# indent-print main structural elements
depth = 0
out = []
for m in re.finditer(r'<(/?)(\w+)([^>]*)>', body2):
    close, tag, attrs = m.groups()
    if tag in ("br", "img", "input", "meta", "link", "path", "circle"):
        if not close and tag == "img":
            out.append("  " * depth + f"<img {attrs.strip()[:60]}>")
        continue
    if close:
        depth = max(0, depth - 1)
        continue
    cls = re.search(r'class="([^"]*)"', attrs)
    ident = re.search(r'id="([^"]*)"', attrs)
    label = tag + (f".{cls.group(1)}" if cls else "") + (f"#{ident.group(1)}" if ident else "")
    out.append("  " * depth + f"<{label}>")
    if tag not in ("p", "span", "small", "h1", "h2", "h3", "option", "b"):
        depth += 1
# text between tags
print("\n".join(out[:150]))

print("\n=== key text content ===")
plain = re.sub(r'<[^>]+>', '|', body2)
plain = re.sub(r'\|+', ' | ', plain)
plain = re.sub(r'\s+', ' ', plain)
for kw in ["Browse by seasons", "ARTWORK SPOTLIGHT", "reference-note", "artwork", "Explore web series", "results", "Showing", "notice"]:
    for m in re.finditer(re.escape(kw), plain):
        print(f"[{kw}] …{plain[max(0, m.start()-90):m.start()+190]}…")
        break

print("\n=== season chips region ===")
i = plain.find("Browse by seasons")
if i >= 0:
    print(plain[i:i+700])

print("\n=== toolbar region ===")
i = plain.find("Explore web series")
if i >= 0:
    print(plain[i:i+400])

print("\n\n=== ZEO DB REALITY ===")
db = sqlite3.connect("file:/home/z/my-project/data/zeo/zeo.db?mode=ro", uri=True)
cur = db.cursor()
for q in [
    "SELECT COUNT(*) FROM series",
    "SELECT COUNT(*) FROM series WHERE logo != '' AND eps > 0 AND year BETWEEN 1900 AND 2027 AND LENGTH(TRIM(name)) >= 3",
    "SELECT COUNT(*) FROM episodes",
    "SELECT COUNT(*) FROM (SELECT sid, COUNT(DISTINCT season) s FROM episodes GROUP BY sid)",
]:
    print(q[:80], "→", cur.execute(q).fetchone()[0])
print("indexes on episodes:", cur.execute("SELECT name, sql FROM sqlite_master WHERE tbl_name='episodes' AND type='index'").fetchall())
print("indexes on series:", cur.execute("SELECT name, sql FROM sqlite_master WHERE tbl_name='series' AND type='index'").fetchall())
print("langs samples:", cur.execute("SELECT langs, COUNT(*) c FROM series WHERE langs IS NOT NULL AND langs != '' GROUP BY langs ORDER BY c DESC LIMIT 8").fetchall())
print("null/empty langs:", cur.execute("SELECT COUNT(*) FROM series WHERE langs IS NULL OR langs = ''").fetchone()[0])
print("season-count distribution (series with episodes):")
for r in cur.execute("SELECT s, COUNT(*) c FROM (SELECT sid, COUNT(DISTINCT season) s FROM episodes GROUP BY sid) GROUP BY s ORDER BY s LIMIT 12"):
    print("  ", r)
print("slide titles lookup:")
for t in ["Carrie", "The Traitors (Telugu)", "Lanterns", "WAR"]:
    rows = cur.execute(
        "SELECT id, name, year, langs, eps, logo != '' FROM series WHERE name = ? OR name LIKE ? LIMIT 4", (t, f"%{t}%")
    ).fetchall()
    print(f"  {t!r}:", rows)
db.close()
