#!/usr/bin/env python3
"""End-to-end proxy verification: find live streams, verify manifest rewrite + segment relay."""
import json
import re
import html as H
import urllib.parse
import urllib.request
import urllib.error

BASE = "http://localhost:3000/api/stream-proxy"


def get(url, timeout=25):
    try:
        r = urllib.request.urlopen(url, timeout=timeout)
        return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()
    except Exception:
        return 0, b""


def main():
    channels = json.load(urllib.request.urlopen("http://localhost:3000/api/catalog/channels?limit=60"))["items"]
    verified_manifests = 0
    verified_segments = 0

    for ch in channels:
        if verified_segments >= 2 and verified_manifests >= 4:
            break
        full = json.load(
            urllib.request.urlopen(
                f"http://localhost:3000/api/catalog/channel/{urllib.parse.quote(ch['id'])}"
            )
        )
        for src in full["sources"][:2]:
            u = urllib.parse.quote(src["u"], safe="")
            status, body = get(f"{BASE}?ch={urllib.parse.quote(ch['id'])}&u={u}", 15)
            text = body.decode(errors="replace")
            if status != 200 or "#EXTM3U" not in text:
                continue
            verified_manifests += 1
            if verified_segments < 2:
                # walk one level down to a media playlist, then relay one segment
                uris = [H.unescape(m) for m in re.findall(r"&u=([^&\s]+)&", text) ]
                # simpler: find our proxy URLs in raw text
                uris = re.findall(r"/api/stream-proxy\?ch=[^&]+&u=(\S+?)(?:\s|$)", text)
                child = None
                for cand in uris:
                    dec = urllib.parse.unquote(cand)
                    if ".m3u8" in dec:
                        child = cand
                        break
                if not child:
                    # maybe the manifest itself is a media playlist with segments
                    child_candidates = re.findall(r"/api/stream-proxy\?[^ \t\n\r]+", text)
                    seg_line = None
                    for line in text.splitlines():
                        line = line.strip()
                        if line and not line.startswith("#") and ".m3u8" not in urllib.parse.unquote(line):
                            seg_line = line
                            break
                    if seg_line:
                        st3, b3 = get("http://localhost:3000" + seg_line, 30)
                        print(f"  segment (same-level) -> HTTP {st3}, {len(b3):,} bytes")
                        if st3 == 200 and len(b3) > 10000:
                            verified_segments += 1
                else:
                    st2, b2 = get("http://localhost:3000" + f"/api/stream-proxy?ch={urllib.parse.quote(ch['id'])}&u={child}", 15)
                    t2 = b2.decode(errors="replace")
                    if st2 == 200 and "#EXTM3U" in t2:
                        seg_line = next(
                            (
                                l.strip()
                                for l in t2.splitlines()
                                if l.strip() and not l.strip().startswith("#") and ".m3u8" not in urllib.parse.unquote(l.strip())
                            ),
                            None,
                        )
                        if seg_line:
                            st3, b3 = get("http://localhost:3000" + seg_line, 40)
                            ok = st3 == 200 and len(b3) > 10000
                            print(f"  {full['name'][:30]:30} variant {st2} -> segment HTTP {st3}, {len(b3):,} bytes {'OK' if ok else 'FAIL'}")
                            if ok:
                                verified_segments += 1
            break  # one source per channel is enough
    print(f"\nmanifests rewritten OK: {verified_manifests}")
    print(f"segments relayed OK:    {verified_segments}")


if __name__ == "__main__":
    main()
