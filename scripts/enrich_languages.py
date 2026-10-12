#!/usr/bin/env python3
"""
Enrich data/channels.json with per-channel languages from the iptv-org API
(channels.json + feeds.json + languages.json), then add a languages facet
summary to data/meta.json.

Additive only: writes a new optional "langs" field (array of ISO-639-3 codes,
max 3) on each channel and a "languages" array in meta.json. If any fetch
fails, exits non-zero WITHOUT touching existing data files.
"""
import json
import sys
import time
import urllib.request
from collections import Counter

API = "https://iptv-org.github.io/api/{}"
DATA = "/home/z/my-project/data"


def fetch(name: str):
    url = API.format(name)
    print(f"fetching {url} ...", flush=True)
    t0 = time.time()
    req = urllib.request.Request(url, headers={"User-Agent": "streamplay-catalog/1.0"})
    with urllib.request.urlopen(req, timeout=120) as r:
        payload = json.load(r)
    print(f"  {len(payload):,} records in {time.time() - t0:.1f}s", flush=True)
    return payload


def main() -> None:
    channels = json.load(open(f"{DATA}/channels.json"))
    iptv_channels = fetch("channels.json")
    feeds = fetch("feeds.json")
    lang_names = {l["code"]: l["name"] for l in fetch("languages.json")}

    # channel languages = union of feed languages
    by_channel: dict[str, set] = {}
    for f in feeds:
        ch = f.get("channel")
        langs = f.get("languages") or []
        if ch and langs:
            by_channel.setdefault(ch, set()).update(langs)

    iptv_by_id = {c.get("id"): c for c in iptv_channels}
    matched = 0
    counter = Counter()
    for c in channels:
        langs = by_channel.get(c["id"])
        if not langs:
            # fallback: iptv-org channel broadcast_area implies nothing; skip
            c.setdefault("langs", [])
            continue
        # order: keep insertion order of frequency in names (stable, capped 3)
        ordered = sorted(langs)
        c["langs"] = ordered[:3]
        matched += 1
        for code in c["langs"]:
            counter[code] += 1

    languages_meta = [
        {"code": code, "name": lang_names.get(code, code), "count": n}
        for code, n in counter.most_common()
    ]

    # keep languages with a meaningful count (>= 15 channels) so the filter
    # list stays usable
    languages_meta = [l for l in languages_meta if l["count"] >= 15]

    meta = json.load(open(f"{DATA}/meta.json"))
    meta["languages"] = languages_meta

    with open(f"{DATA}/channels.json", "w") as f:
        json.dump(channels, f, separators=(",", ":"))
    with open(f"{DATA}/meta.json", "w") as f:
        json.dump(meta, f, separators=(",", ":"))

    print(f"matched {matched:,}/{len(channels):,} channels with language data")
    print(f"languages facet: {len(languages_meta)} (top: {[l['name'] for l in languages_meta[:8]]})")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # noqa: BLE001
        print(f"ENRICHMENT FAILED — data files untouched: {e}", file=sys.stderr)
        sys.exit(1)
