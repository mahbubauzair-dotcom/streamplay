#!/usr/bin/env python3
"""Honest functional audit of StreamPlay content (2026-10).

Probes a random sample through the SAME paths the app uses:
  - LIVE TV : direct fetch -> local stream-proxy relay (HLS sniff), like
              probe_availability.py, on a random sample of data/channels.json
  - MOVIES  : random zeo.db ids -> GET /api/zeo/vod?kind=movie with Range
  - EPISODES: random episode ids -> /api/zeo/vod?kind=ep
VOD probes are sequential (panel max_connections=1). Live probes threaded.

Output: JSON to stdout + written to download/functional-audit.json
"""
import concurrent.futures as cf
import json
import random
import sqlite3
import threading
import time
import urllib.parse
import urllib.request

BASE = "http://localhost:3000"
UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)
LIVE_SAMPLE = 300
MOVIE_SAMPLE = 120
EP_SAMPLE = 80
OUT = "/home/z/my-project/download/functional-audit.json"

lock = threading.Lock()
live_done = 0


def sniff(resp, timeout) -> bool:
    try:
        ct = (resp.headers.get("Content-Type") or "").lower()
        body = resp.read(512)
        if ct and any(t in ct for t in ("mpegurl", "mp2t", "video/", "octet-stream")):
            return True
        return body.lstrip()[:7] == b"#EXTM3U"
    except Exception:
        return False


def probe_direct(url: str, ua: str | None, rf: str | None) -> bool:
    try:
        headers = {"User-Agent": ua or UA}
        if rf:
            headers["Referer"] = rf
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=7) as r:
            return r.status == 200 and sniff(r, 7)
    except Exception:
        return False


def probe_relay(channel_id: str, url: str) -> bool:
    try:
        q = urllib.parse.urlencode({"u": url, "id": channel_id})
        req = urllib.request.Request(f"{BASE}/api/stream-proxy?{q}")
        with urllib.request.urlopen(req, timeout=12) as r:
            return r.status == 200 and sniff(r, 12)
    except Exception:
        return False


def probe_channel(ch) -> bool:
    """Verbatim port of probe_availability.py check_channel (verdict != dead)."""
    cid = ch["id"]
    for idx, src in enumerate(ch["sources"][:2]):
        u, p = src["u"], src["p"]
        ua, rf = src.get("ua"), src.get("rf")
        if p == 0:
            if probe_direct(u, ua, rf):
                return True
            if probe_relay(cid, u):
                return True
        else:
            if probe_relay(cid, u):
                return True
            if u.startswith("https") and not ua and not rf and probe_direct(u, ua, rf):
                return True
    return False


def live_probe(sample_n):
    global live_done
    chans = json.load(open("/home/z/my-project/data/channels.json"))
    # channels.json is a list of channel dicts; peek structure defensively
    if isinstance(chans, dict):
        chans = chans.get("channels") or list(chans.values())[0]
    sample = random.sample(chans, min(sample_n, len(chans)))
    working = 0
    per_group: dict[str, list[int]] = {}
    with cf.ThreadPoolExecutor(max_workers=24) as ex:
        futs = {ex.submit(probe_channel, ch): ch for ch in sample}
        for fut in cf.as_completed(futs):
            ch = futs[fut]
            ok = bool(fut.result())
            cats = ch.get("categories") or []
            key = cats[0] if cats else "other"
            agg = ("verified" if ch.get("verified") else "community")
            for k in (key, agg):
                per_group.setdefault(k, [0, 0])
                per_group[k][1] += 1
                per_group[k][0] += ok
            working += ok
            with lock:
                live_done += 1
                if live_done % 50 == 0:
                    print(f"  live: {live_done}/{len(sample)} probed, {working} ok", flush=True)
    return {
        "catalog_total": len(chans),
        "sample": len(sample),
        "working": working,
        "rate": round(100 * working / len(sample), 1),
        "breakdown": {k: {"ok": v[0], "n": v[1], "rate": round(100 * v[0] / v[1], 1)} for k, v in per_group.items()},
    }


def vod_probe(kind: str, sample_n: int, table: str):
    db = sqlite3.connect("/home/z/my-project/data/zeo/zeo.db")
    ids = [r[0] for r in db.execute(f"SELECT id FROM {table} ORDER BY RANDOM() LIMIT ?", (sample_n,))]
    ok = 0
    for i, cid in enumerate(ids):
        try:
            req = urllib.request.Request(
                f"{BASE}/api/zeo/vod?kind={kind}&id={cid}",
                headers={"Range": "bytes=0-1023", "User-Agent": UA},
            )
            with urllib.request.urlopen(req, timeout=25) as r:
                if r.status in (200, 206) and r.read(64):
                    ok += 1
        except Exception:
            pass
        if (i + 1) % 20 == 0:
            print(f"  {kind}: {i + 1}/{len(ids)} probed, {ok} ok", flush=True)
        time.sleep(0.35)
    return {"pool_total": db.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0],
            "sample": len(ids), "working": ok, "rate": round(100 * ok / len(ids), 1)}


if __name__ == "__main__":
    import sys
    random.seed(20261012)
    phase = sys.argv[1] if len(sys.argv) > 1 else "all"
    try:
        report = json.load(open(OUT))
    except Exception:
        report = {}
    if phase in ("live", "all"):
        print("== LIVE TV sample ==" , flush=True)
        report["live_tv"] = live_probe(LIVE_SAMPLE)
        json.dump(report, open(OUT, "w"), indent=1)
    if phase in ("vod", "all"):
        print("== MOVIES sample ==", flush=True)
        report["movies"] = vod_probe("movie", MOVIE_SAMPLE, "movies")
        json.dump(report, open(OUT, "w"), indent=1)
        print("== EPISODES sample ==", flush=True)
        report["episodes"] = vod_probe("ep", EP_SAMPLE, "episodes")
        json.dump(report, open(OUT, "w"), indent=1)
    print(json.dumps(report, indent=1))
