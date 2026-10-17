#!/usr/bin/env python3
"""Poll production until the new deployment is live.

Markers (only exist in the d094b9e deployment):
  - /hero/live-news.jpg          -> hero slide 7 art (Task 26)
  - /api/catalog/series          -> webseries discovery API (Task 25)
"""
import time
import urllib.request
import sys

BASE = "https://stream.playbeatdigital.store"
MARKERS = ["/hero/live-news.jpg", "/api/catalog/series?limit=1"]
TIMEOUT_S = 300
INTERVAL = 10

deadline = time.time() + TIMEOUT_S
while time.time() < deadline:
    states = []
    for m in MARKERS:
        try:
            req = urllib.request.Request(BASE + m, method="GET", headers={"User-Agent": "deploy-poll"})
            with urllib.request.urlopen(req, timeout=15) as r:
                states.append((m, r.status))
        except Exception as e:
            states.append((m, getattr(e, "code", str(e)[:40])))
    ok = all(s == 200 for _, s in states)
    print(" | ".join(f"{m.split('/')[-1].split('?')[0]}:{s}" for m, s in states), flush=True)
    if ok:
        print("DEPLOY LIVE: all markers 200")
        sys.exit(0)
    time.sleep(INTERVAL)
print("TIMEOUT waiting for deploy")
sys.exit(1)
