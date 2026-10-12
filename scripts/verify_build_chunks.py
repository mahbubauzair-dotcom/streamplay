#!/usr/bin/env python3
"""Verify that every static chunk referenced by the standalone build's
prerendered HTML / server files actually exists in the standalone static dir.

Exit 0 = consistent, exit 1 = missing chunks (build raced / poisoned).
"""
import re
import sys
from pathlib import Path

ROOT = Path("/home/z/my-project/.next/standalone/.next")
STATIC = ROOT / "static" / "chunks"
SERVER = ROOT / "server"

if not STATIC.exists():
    print("NO static/chunks dir — build incomplete")
    sys.exit(1)

on_disk = {p.name for p in STATIC.rglob("*.js")} | {p.name for p in STATIC.rglob("*.css")}

refs: set[str] = set()
pat = re.compile(r"static/(?:chunks|css)/([a-zA-Z0-9._-]+\.(?:js|css))")

# scan prerendered HTML + server files for chunk references
for base in (SERVER / "app", SERVER / "chunks"):
    if not base.exists():
        continue
    for f in base.rglob("*"):
        if f.is_file() and f.stat().st_size < 8_000_000:
            try:
                text = f.read_text(errors="ignore")
            except Exception:
                continue
            refs.update(pat.findall(text))

# also the client runtime loader's chunk map
runtime = STATIC / "turbopack-545e9cc9493a73de.js"
for f in STATIC.glob("turbopack-*.js"):
    refs.update(pat.findall(f.read_text(errors="ignore")))

missing = sorted(r for r in refs if r not in on_disk)
print(f"refs={len(refs)} on_disk={len(on_disk)} missing={len(missing)}")
for m in missing[:10]:
    print("  MISSING:", m)
sys.exit(1 if missing else 0)
