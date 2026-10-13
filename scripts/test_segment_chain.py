#!/usr/bin/env python3
"""Full hls.js-path verification through the PRODUCTION relay:
manifest -> (rewritten child playlist) -> segment bytes.
Uses ONLY the proxy-rewritten URLs exactly as the browser would request them.
"""
import json
import subprocess
import urllib.parse

ORIGIN = "https://stream.playbeatdigital.store"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"


def curl_bytes(url, max_time=20):
    r = subprocess.run(
        ["curl", "-s", "--max-time", str(max_time), "-A", UA, "-L",
         "-w", "\n===STATUS:%{http_code}===", url],
        capture_output=True,
    )
    raw, _, tail = r.stdout.rpartition(b"===STATUS:")
    st = tail.split(b"===")[0].decode(errors="replace").strip()
    return st, raw


def relay_url(ch, u):
    return f"{ORIGIN}/api/stream-proxy?ch={urllib.parse.quote(ch)}&u={urllib.parse.quote(u, safe='')}"


def first_media_line(text):
    for line in text.splitlines():
        line = line.strip()
        if line and not line.startswith("#"):
            return line
    return None


def abs_url(u):
    if u.startswith("/"):
        return ORIGIN + u
    return u


def test_channel(cid, src_url):
    # 1. manifest through relay
    st, raw = curl_bytes(relay_url(cid, src_url))
    if st != "200":
        return f"manifest:{st}"
    manifest = raw.decode(errors="replace")
    child = first_media_line(manifest)
    if not child:
        return "manifest-empty"
    child = abs_url(child)
    # 2. child playlist (already proxy-rewritten by the server)
    st2, raw2 = curl_bytes(child)
    if st2 != "200":
        return f"child:{st2}"
    child_text = raw2.decode(errors="replace")
    seg = first_media_line(child_text)
    if not seg:
        # maybe a master -> pick first URI from master instead
        if child == first_media_line(manifest):
            return "child-no-media"
        return "child-empty"
    seg = abs_url(seg)
    # 3. segment bytes through relay
    st3, raw3 = curl_bytes(seg, max_time=25)
    return f"seg:{st3} bytes={len(raw3)} magic={raw3[:1].hex()}"


def main():
    picks = []
    for q, k in [("?limit=15", "top"), ("?category=news&limit=10", "news"), ("?category=sports&limit=10", "sports")]:
        r = subprocess.run(["curl", "-s", f"{ORIGIN}/api/catalog/channels{q}"], capture_output=True, text=True)
        d = json.loads(r.stdout)
        for it in d["items"]:
            picks.append((it["id"], it["name"]))

    seen = set()
    results = []
    for cid, name in picks:
        if cid in seen:
            continue
        seen.add(cid)
        r = subprocess.run(["curl", "-s", f"{ORIGIN}/api/catalog/channel/{urllib.parse.quote(cid)}"], capture_output=True, text=True)
        ch = json.loads(r.stdout)
        srcs = [s["u"] for s in ch.get("sources", [])]
        # test the FIRST source that is an https .m3u8 (what attempt 0 usually is)
        verdict = None
        for u in srcs:
            if ".m3u8" in u.lower() or "/m3u" in u.lower():
                verdict = test_channel(cid, u)
                if "seg:200" in verdict:
                    break
        results.append((cid, name, verdict or "no-m3u8-src"))
        print(f"{cid:44s} {results[-1][2]}")

    ok = sum(1 for r in results if r[2] and "seg:200" in r[2])
    print(f"\nFULL CHAIN OK: {ok}/{len(results)}")


if __name__ == "__main__":
    main()
