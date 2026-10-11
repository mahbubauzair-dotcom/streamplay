#!/usr/bin/env python3
"""StreamPlay — live channel availability sweep.

Probes every channel in data/channels.json using the same failover chain
the app uses in production:
  1. direct fetch (best/score-ranked source first)
  2. local stream-proxy relay (handles http/CORS/UA/referrer)
  3. next backup source (up to 2 sources per channel)

A channel counts as WORKING if any attempt returns a playable HLS
manifest (content-type or #EXTM3U sniff). Results are checkpointed so
the sweep can resume after interruption.

Usage: python3 scripts/probe_availability.py [--limit N] [--threads N]
Output: download/availability-results.json + progress printed to stdout.
"""
import concurrent.futures as cf
import json
import sys
import threading
import time
import urllib.parse
import urllib.request

BASE = "http://localhost:3000"
UA_BROWSER = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)
RESULTS_PATH = "/home/z/my-project/download/availability-results.json"
DIRECT_TIMEOUT = 7
RELAY_TIMEOUT = 12

lock = threading.Lock()
done_count = 0
results: dict[str, str] = {}


def load_results() -> dict[str, str]:
    try:
        return json.load(open(RESULTS_PATH))
    except Exception:
        return {}


def save_results():
    with open(RESULTS_PATH, "w") as f:
        json.dump(results, f)


def sniff(resp, timeout) -> bool:
    """True if response looks like a playable HLS/media payload."""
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
        headers = {"User-Agent": ua or UA_BROWSER}
        if rf:
            headers["Referer"] = rf
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=DIRECT_TIMEOUT) as r:
            return r.status == 200 and sniff(r, DIRECT_TIMEOUT)
    except Exception:
        return False


def probe_relay(channel_id: str, url: str) -> bool:
    try:
        q = urllib.parse.urlencode({"u": url, "id": channel_id})
        req = urllib.request.Request(f"{BASE}/api/stream-proxy?{q}")
        with urllib.request.urlopen(req, timeout=RELAY_TIMEOUT) as r:
            return r.status == 200 and sniff(r, RELAY_TIMEOUT)
    except Exception:
        return False


def check_channel(ch: dict) -> str:
    """Returns how the channel was reached: direct | relay | direct-fallback | relay-fallback | dead."""
    cid = ch["id"]
    for idx, src in enumerate(ch["sources"][:2]):
        u, p = src["u"], src["p"]
        ua, rf = src.get("ua"), src.get("rf")
        suffix = "" if idx == 0 else "-fallback"
        if p == 0:
            if probe_direct(u, ua, rf):
                return "direct" + suffix
            if probe_relay(cid, u):
                return "relay" + suffix
        else:
            if probe_relay(cid, u):
                return "relay" + suffix
            if u.startswith("https") and not ua and not rf and probe_direct(u, ua, rf):
                return "direct" + suffix
    return "dead"


def main():
    limit = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else None
    threads = int(sys.argv[sys.argv.index("--threads") + 1]) if "--threads" in sys.argv else 120

    channels = json.load(open("/home/z/my-project/data/channels.json"))
    if limit:
        channels = channels[:limit]

    global results, done_count
    results = load_results()
    pending = [c for c in channels if c["id"] not in results]
    print(f"catalog={len(channels)} cached={len(results)} pending={len(pending)} threads={threads}", flush=True)

    t0 = time.time()
    with cf.ThreadPoolExecutor(max_workers=threads) as pool:
        futures = {pool.submit(check_channel, ch): ch for ch in pending}
        for fut in cf.as_completed(futures):
            ch = futures[fut]
            try:
                verdict = fut.result()
            except Exception:
                verdict = "dead"
            with lock:
                results[ch["id"]] = verdict
                done_count += 1
                if done_count % 200 == 0:
                    alive = sum(1 for v in results.values() if v != "dead")
                    rate = done_count / (time.time() - t0)
                    eta = (len(pending) - done_count) / max(rate, 1)
                    print(f"[{done_count}/{len(pending)}] working={alive} rate={rate:.0f}/s eta={eta:.0f}s", flush=True)
            if done_count % 1000 == 0:
                with lock:
                    save_results()

    save_results()

    # final summary
    tally: dict[str, int] = {}
    for v in results.values():
        tally[v] = tally.get(v, 0) + 1
    total = len(results)
    working = total - tally.get("dead", 0)
    print("\n=== FINAL SUMMARY ===", flush=True)
    print(f"probed: {total}", flush=True)
    print(f"working: {working} ({working * 100 / max(total, 1):.1f}%)", flush=True)
    for k in sorted(tally):
        print(f"  {k}: {tally[k]}", flush=True)


if __name__ == "__main__":
    main()
