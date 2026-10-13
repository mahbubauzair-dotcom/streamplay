#!/usr/bin/env python3
"""Test the playback chain on production for channels a user would actually click.

For each channel returned by the same API calls the SPA makes (home rails order),
fetch sources, build the SAME attempt chain as buildAttempts() (direct+relay,
capped at 8), and test: direct manifest fetch + production relay manifest fetch.
"""
import json
import subprocess
import sys
import urllib.parse

ORIGIN = "https://stream.playbeatdigital.store"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"


def curl_json(url):
    r = subprocess.run(
        ["curl", "-s", "--max-time", "20", url],
        capture_output=True, text=True,
    )
    try:
        return json.loads(r.stdout)
    except Exception:
        return None


def head_status(url, extra=None):
    cmd = ["curl", "-s", "-o", "/dev/null", "-w", "%{http_code}", "--max-time", "15",
           "-A", UA, "-L", url]
    if extra:
        cmd.extend(extra)
    r = subprocess.run(cmd, capture_output=True, text=True)
    return r.stdout.strip()


def attempts_for(sources):
    """Mirror buildAttempts(): for each source, direct (if p==0) + relay; cap 8."""
    out = []
    n = 1
    for s in sources:
        if s.get("p") == 0:
            out.append(("direct", s["u"]))
        out.append(("relay", s["u"]))
        n += 1
        if len(out) >= 8:
            break
    return out[:8]


def main():
    # 1. What the home page shows: rails come from /api/catalog/channels sorted by score
    #    (home hero = top of list). Sample across several queries the SPA makes.
    samples = []
    for q, label in [
        ("?limit=12", "top-scored (home hero + first rail)"),
        ("?category=news&limit=6", "news rail"),
        ("?category=sports&limit=6", "sports rail"),
        ("?category=entertainment&limit=6", "entertainment rail"),
    ]:
        d = curl_json(f"{ORIGIN}/api/catalog/channels{q}")
        if d and d.get("items"):
            samples.append((label, d["items"]))

    ok_relay = ok_direct = dead_relay = dead_direct = 0
    details = []
    for label, items in samples:
        print(f"\n=== {label} ===")
        for it in items:
            ch = curl_json(f"{ORIGIN}/api/catalog/channel/{urllib.parse.quote(it['id'])}")
            if not ch or "sources" not in ch:
                print(f"  {it['id']}: NO SOURCES/FETCH FAIL")
                continue
            atts = attempts_for(ch["sources"])
            first_ok = None
            kinds = []
            for kind, u in atts:
                if ".mpd" in u.lower():
                    kinds.append(f"{kind}:mpd-skip")
                    continue
                if kind == "direct":
                    st = head_status(u)
                    if st == "200":
                        ok_direct += 1
                        if first_ok is None:
                            first_ok = f"direct {u[:60]}"
                    else:
                        dead_direct += 1
                    kinds.append(f"{kind}:{st}")
                else:
                    prox = f"{ORIGIN}/api/stream-proxy?ch={urllib.parse.quote(ch['id'])}&u={urllib.parse.quote(u, safe='')}"
                    st = head_status(prox)
                    if st == "200":
                        ok_relay += 1
                        if first_ok is None:
                            first_ok = f"relay {u[:60]}"
                    else:
                        dead_relay += 1
                    kinds.append(f"{kind}:{st}")
                if first_ok:
                    break
            verdict = "PLAYABLE" if first_ok else "SIGNAL-LOST"
            details.append((it["id"], it["name"], verdict, first_ok or "", ";".join(kinds)))
            print(f"  {it['id']:42s} {verdict:12s} {' | '.join(kinds)}")

    print(f"\n=== SUMMARY ===")
    print(f"relay 200: {ok_relay}  direct 200: {ok_direct}  relay fail: {dead_relay}  direct fail: {dead_direct}")
    n_play = sum(1 for d in details if d[2] == "PLAYABLE")
    print(f"channels playable (first 8 attempts): {n_play}/{len(details)}")


if __name__ == "__main__":
    main()
