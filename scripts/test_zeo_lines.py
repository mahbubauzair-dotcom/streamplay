#!/usr/bin/env python3
"""Test panel lines against the Xtream API — credentials come from env, never committed.

Usage:
  XTREAM_LINES='[["label","user","pass"],...]' \
  XTREAM_BASE="http://host:8880" \
  python3 scripts/test_zeo_lines.py
"""
import json
import os
import urllib.request

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
BASE = os.environ.get("XTREAM_BASE", "http://stream.playbeat.live:8880")

lines = [tuple(x) for x in json.loads(os.environ.get("XTREAM_LINES", "[]"))]
if not lines:
    raise SystemExit(
        "ERROR: XTREAM_LINES env var required, e.g. "
        "XTREAM_LINES='[[\"L1\",\"user\",\"pass\"],...]' (env only, never hardcode)"
    )

for label, u, p in lines:
    url = f"{BASE}/player_api.php?username={u}&password={p}"
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            d = json.load(r)
        ui = d.get("user_info", {})
        if ui.get("auth"):
            print(f"{label:24} {u}/{p}  ✅ ACTIVE — expiry={ui.get('exp_date')} maxconn={ui.get('max_connections')}")
        else:
            print(f"{label:24} {u}/{p}  ❌ {ui.get('message') or ui.get('status')}")
    except Exception as e:
        print(f"{label:24} {u}/{p}  ❌ ERR {str(e)[:60]}")
