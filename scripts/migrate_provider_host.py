#!/usr/bin/env python3
"""Migrate the synthetic provider host in the catalog data.

Old (xtream.ts era):  http://xtream.live.internal/live/<sid>.m3u8
New (provider pool):  http://sp-pool.internal/live/<sid>.m3u8

The synthetic host is never DNS-resolved; it only exists to mark provider
sources for the server-side relay. Both hosts stay resolvable in the proxy
during the transition, but the dataset itself moves fully to the new name
so no "xtream" reference survives anywhere.

Backs up data/ to data/.backup-<stamp>/ first. Verifies counts after.
"""
import json
import shutil
import time
from pathlib import Path

ROOT = Path("/home/z/my-project")
DATA = ROOT / "data"
OLD = "http://xtream.live.internal/live/"
NEW = "http://sp-pool.internal/live/"

stamp = time.strftime("%Y%m%d-%H%M%S")
backup = DATA / f".backup-{stamp}"
backup.mkdir(exist_ok=True)

for name in ("channels.json", "meta.json"):
    src = DATA / name
    shutil.copy2(src, backup / name)

    raw = src.read_text()
    n = raw.count(OLD)
    if n:
        raw = raw.replace(OLD, NEW)
        src.write_text(raw)
    print(f"{name}: replaced {n} occurrence(s)")

# Verify: parse and count provider channels
ch = json.loads((DATA / "channels.json").read_text())
prov = [c for c in ch if any(s["u"].startswith(NEW) for s in c.get("sources", []))]
legacy = [c for c in ch if any(OLD in s["u"] for s in c.get("sources", []))]
print(f"total channels: {len(ch)}")
print(f"provider (sp-pool.internal): {len(prov)}")
print(f"legacy (xtream.live.internal): {len(legacy)}")

# sample
if prov:
    s = prov[0]["sources"][0]["u"]
    print(f"sample: id={prov[0]['id']} u={s}")

# leak check: flag any bare 8-hex token (credential-shaped) or panel host in data
blob = (DATA / "channels.json").read_text() + (DATA / "meta.json").read_text()
import re as _re
hits = set(_re.findall(r'"(?:u|name|logo|categories)[^"]*":\s*"[^"]*[0-9a-f]{8}[^"]*"', blob))
hits |= {m for m in _re.findall(r"[0-9a-f]{8}", blob) if len(set(m)) > 3}
if hits:
    print(f"LEAK: credential-shaped tokens present: {sorted(hits)[:3]}...")
    raise SystemExit(1)
print("credential leak check: CLEAN")
