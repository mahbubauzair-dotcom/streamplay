#!/usr/bin/env python3
"""Diagnose Zeo/GEO panel 403: Cloudflare block vs port vs UA.

Credentials come from env only — never hardcode them here:
  XTREAM_USER=<u> XTREAM_PASS=<p> python3 scripts/diag_zeo.py
"""
import os
import urllib.request, urllib.error

U = os.environ.get("XTREAM_USER", "")
P = os.environ.get("XTREAM_PASS", "")
ORIGIN = os.environ.get("XTREAM_ORIGIN_IP", "")  # optional, e.g. resolved origin IP
if not U or not P:
    raise SystemExit("ERROR: XTREAM_USER / XTREAM_PASS env vars required")

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"

targets = [
    ("domain:8880 api", f"http://stream.playbeat.live:8880/player_api.php?username={U}&password={P}"),
    ("domain:8880 m3u", f"http://stream.playbeat.live:8880/get.php?username={U}&password={P}&type=m3u_plus"),
    ("domain:2086 root", "http://stream.playbeat.live:2086/"),
]
if ORIGIN:
    targets += [
        ("origin:8880 api", f"http://{ORIGIN}:8880/player_api.php?username={U}&password={P}"),
        ("origin:8880 m3u", f"http://{ORIGIN}:8880/get.php?username={U}&password={P}&type=m3u_plus"),
    ]

for label, url in targets:
    for ua_label, ua in [("plain", None), ("browser", UA)]:
        headers = {"User-Agent": ua} if ua else {}
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                body = r.read(150)
                print(f"{label:18} [{ua_label:7}] HTTP {r.status} ct={r.headers.get('Content-Type','')[:22]!r} body={body[:110]!r}")
                break
        except urllib.error.HTTPError as e:
            body = e.read(200)
            hdrs = dict(e.headers or {})
            cf = "CLOUDFLARE-BLOCK" if (b"cloudflare" in body.lower() or "cloudflare" in hdrs.get("Server", "").lower()) else ""
            print(f"{label:18} [{ua_label:7}] HTTP {e.code} {cf} server={hdrs.get('Server','')[:20]!r} body={body[:110]!r}")
        except Exception as e:
            print(f"{label:18} [{ua_label:7}] ERR {str(e)[:80]}")
