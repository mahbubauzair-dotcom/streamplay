#!/usr/bin/env python3
"""Channel health prober for StreamPlay.

Probes live-channel manifest URLs directly (same header strategy as
/api/stream-proxy: per-source UA/Referer when present, Chrome UA fallback)
and records which channels were CONFIRMED WORKING from this vantage point.

Honesty rules:
  - Only successes are recorded (a sandbox/geo failure is NOT proof a channel
    is dead — it stays unmarked and keeps its normal ranking).
  - Results land in data/channel_health.json with a generatedAt timestamp.

Usage:
  python3 scripts/probe_channels.py candidates            # deep-probe editorial candidates
  python3 scripts/probe_channels.py bulk [N=1000] [C=40]  # probe top-N channels by stored score order
"""
import json
import sys
import time
import urllib.request
import urllib.error
import ssl
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path("/home/z/my-project")
CHANNELS = json.loads((ROOT / "data" / "channels.json").read_text())
OUT = ROOT / "data" / "channel_health.json"

DEFAULT_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
)
CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE  # some public CDNs have broken chains; proxy is lenient too


def fetch(url: str, ua: str | None, rf: str | None, timeout: float = 6.0):
    req = urllib.request.Request(url, headers={"User-Agent": ua or DEFAULT_UA, "Accept": "*/*"})
    if rf:
        req.add_header("Referer", rf)
    t0 = time.monotonic()
    with urllib.request.urlopen(req, timeout=timeout, context=CTX) as r:
        body = r.read(65536)
        return r.status, r.headers.get("Content-Type", ""), body, (time.monotonic() - t0) * 1000


def looks_like_manifest(status: int, ctype: str, body: bytes) -> bool:
    if status < 200 or status >= 300:
        return False
    head = body[:4096].lstrip()
    if head.startswith(b"#EXTM3U") or b"#EXTM3U" in head:
        return True
    ct = ctype.lower()
    return "mpegurl" in ct or "hls" in ct


def probe_channel(ch: dict, max_sources: int = 2) -> tuple[bool, int | None]:
    """Try up to max_sources manifest URLs; True if any is a working HLS manifest."""
    for src in ch.get("sources", [])[:max_sources]:
        u = src.get("u") or ""
        if not u.lower().split("?")[0].endswith((".m3u8", ".m3u")) and "m3u8" not in u.lower():
            continue  # probe script only asserts HLS manifests the player can actually use
        try:
            status, ctype, body, _ = fetch(u, src.get("ua"), src.get("rf"))
            if looks_like_manifest(status, ctype, body):
                return True, None
        except Exception:
            continue
    return False, None


def load_existing() -> dict:
    if OUT.exists():
        return json.loads(OUT.read_text())
    return {}


def save(doc: dict) -> None:
    OUT.write_text(json.dumps(doc, separators=(",", ":")))
    print(f"saved {OUT} ({len(doc.get('ok', {}))} ok entries)")


def candidates() -> None:
    names = ["BloombergTV.us", "ABCNewsLive.us", "France24.fr", "AlJazeeraDocumentary.qa",
             "AlJazeera.qa", "CNN.us", "SkyNews.uk", "Euronews.en"]
    by_id = {c["id"]: c for c in CHANNELS}
    for cid in names:
        ch = by_id.get(cid)
        if not ch:
            print(f"{cid}: NOT IN CATALOG")
            continue
        results = []
        for src in ch.get("sources", []):
            u = src.get("u", "")
            try:
                status, ctype, body, ms = fetch(u, src.get("ua"), src.get("rf"))
                ok = looks_like_manifest(status, ctype, body)
                results.append((ok, round(ms), status, ctype.split(";")[0], u[:60]))
            except Exception as e:
                results.append((False, None, type(e).__name__, "", u[:60]))
        verdict = "WORKING" if any(r[0] for r in results) else "no source verified"
        print(f"\n== {cid} ({ch['name']}, {ch['quality']}, verified={ch['verified']}) -> {verdict}")
        for r in results:
            print("   ", r)


def bulk(n: int, conc: int) -> None:
    pool = CHANNELS[:n]  # stored order is score-desc (catalog relevance)
    doc = load_existing()
    ok_map: dict = doc.get("ok", {})
    t0 = time.monotonic()
    done = [0]

    def work(ch):
        good, _ = probe_channel(ch)
        done[0] += 1
        if done[0] % 100 == 0:
            print(f"  progress {done[0]}/{len(pool)} elapsed {time.monotonic()-t0:.0f}s", flush=True)
        return ch["id"], good

    with ThreadPoolExecutor(max_workers=conc) as ex:
        for cid, good in ex.map(work, pool):
            if good:
                ok_map[cid] = {"at": int(time.time())}
    save({"generatedAt": int(time.time()),
          "note": "Manifest probe from one vantage point; ok = confirmed HLS working. "
                  "Failures are intentionally not recorded (geo/network false negatives).",
          "probed": len(pool), "ok": ok_map})
    print(f"DONE probed={len(pool)} ok={len(ok_map)} in {time.monotonic()-t0:.0f}s")


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "candidates"
    if mode == "candidates":
        candidates()
    else:
        bulk(int(sys.argv[2]) if len(sys.argv) > 2 else 1000,
             int(sys.argv[3]) if len(sys.argv) > 3 else 40)
