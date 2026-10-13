#!/usr/bin/env python3
"""Catalog-wide playback chain analysis against production.

For each sampled channel (in home-rail order), walk the EXACT attempt chain the
browser walks (buildAttempts: direct-first for p=0, then relay; cap 8) and:
  1. test manifest fetch per attempt (direct + production relay)
  2. for the first 200 manifest via relay, also fetch one child URI + one
     segment through the relay (the real browser path)
Report success rate and where the first working attempt sits.
"""
import json
import subprocess
import urllib.parse

ORIGIN = "https://stream.playbeatdigital.store"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.6"


def curl_json(url):
    r = subprocess.run(["curl", "-s", "--max-time", "20", url], capture_output=True, text=True)
    try:
        return json.loads(r.stdout)
    except Exception:
        return None


def fetch(url, max_time=15):
    """Return (status, content_type, first_bytes)."""
    r = subprocess.run(
        ["curl", "-s", "--max-time", str(max_time), "-A", UA, "-L",
         "-w", "\\n===STATUS:%{http_code} TYPE:%{content_type}===", url],
        capture_output=True,
    )
    raw, _, tail = r.stdout.rpartition(b"===STATUS:")
    st, _, ct = tail.partition(b" TYPE:")
    return st.decode(errors="replace").strip(), ct.decode(errors="replace").strip(), raw[:400].decode(errors="replace")


def relay_url(ch, u):
    return f"{ORIGIN}/api/stream-proxy?ch={urllib.parse.quote(ch)}&u={urllib.parse.quote(u, safe='')}"


def walk_chain(ch_id, sources):
    """Return (first_ok_attempt_idx, first_ok_kind, detail, segment_ok)."""
    attempts = []
    n = 1
    for s in sources:
        if s.get("p") == 0:
            attempts.append(("direct", s["u"]))
        attempts.append(("relay", s["u"]))
        n += 1
        if len(attempts) >= 8:
            break
    attempts = attempts[:8]

    seg_ok = None
    for idx, (kind, u) in enumerate(attempts):
        if kind == "direct":
            st, ct, _ = fetch(u)
        else:
            st, ct, body = fetch(relay_url(ch_id, u))
            # deep-check the FIRST relay manifest we get: child playlist + segment
            if st == "200" and seg_ok is None and ("mpegurl" in ct or u.lower().endswith((".m3u8", ".m3u"))):
                child = None
                for line in body.splitlines():
                    line = line.strip()
                    if line and not line.startswith("#"):
                        child = line
                        break
                if child:
                    st2, ct2, body2 = fetch(child)
                    seg = None
                    for l2 in body2.splitlines():
                        l2 = l2.strip()
                        if l2 and not l2.startswith("#"):
                            seg = l2
                            break
                    if seg:
                        st3, ct3, b3 = fetch(seg, max_time=20)
                        seg_ok = f"{st3} len={len(b3)}"
                    else:
                        seg_ok = "no-seg-in-child"
                else:
                    seg_ok = "no-child"
        if st == "200":
            return idx, kind, f"ok@{idx} {kind}", seg_ok
    return None, None, "all-failed", seg_ok


def main():
    total = ok = 0
    results = {}
    for q, label in [
        ("?limit=40", "top"),
        ("?category=news&limit=20", "news"),
        ("?category=sports&limit=20", "sports"),
        ("?category=entertainment&limit=20", "ent"),
        ("?category=movies&limit=20", "movies"),
    ]:
        d = curl_json(f"{ORIGIN}/api/catalog/channels{q}")
        if not d or not d.get("items"):
            continue
        for it in d["items"]:
            cid = it["id"]
            if cid in results:
                continue
            ch = curl_json(f"{ORIGIN}/api/catalog/channel/{urllib.parse.quote(cid)}")
            if not ch or "sources" not in ch:
                continue
            idx, kind, detail, seg = walk_chain(cid, ch["sources"])
            results[cid] = (it["name"], idx, kind, detail, seg)
            total += 1
            if idx is not None:
                ok += 1

    print(f"PLAYABLE within 8 attempts: {ok}/{total}")
    from collections import Counter
    kinds = Counter(r[2] for r in results.values())
    print("first-working:", dict(kinds))
    segs = Counter(str(r[4]) for r in results.values() if r[4] is not None)
    print("segment checks:", dict(segs))
    dead = [(k, v) for k, v in results.items() if v[1] is None]
    print(f"\nDEAD ({len(dead)}):")
    for k, v in dead[:25]:
        print(" ", k, v[0], "| seg:", v[4])
    # where first working attempt sits
    idxs = Counter(r[1] for r in results.values() if r[1] is not None)
    print("\nattempt index of first success:", dict(sorted(idxs.items(), key=lambda x: (x[0] is None, x[0]))))


if __name__ == "__main__":
    main()
