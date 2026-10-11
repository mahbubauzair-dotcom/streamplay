#!/usr/bin/env python3
"""Probe the downloaded IPTV data files to understand structure before curation."""
import json
import re
from collections import Counter

BASE = "/home/z/my-project/repo-analysis"

# ---- channels.json ----
channels = json.load(open(f"{BASE}/channels.json"))
print(f"channels.json: {len(channels):,} channels")
print("  keys:", list(channels[0].keys()))
nsfw = sum(1 for c in channels if c.get("is_nsfw"))
print(f"  nsfw: {nsfw:,}")
print(f"  with country: {sum(1 for c in channels if c.get('country')):,}")
print(f"  with categories: {sum(1 for c in channels if c.get('categories')):,}")
cat_counter = Counter(cat for c in channels for cat in c.get("categories", []))
print("  top categories:", cat_counter.most_common(15))
cc_counter = Counter(c["country"] for c in channels if c.get("country"))
print("  top countries:", cc_counter.most_common(10))

# ---- streams.json ----
streams = json.load(open(f"{BASE}/streams.json"))
print(f"\nstreams.json: {len(streams):,} streams")
print("  keys:", list(streams[0].keys()))
linked = [s for s in streams if s.get("channel")]
print(f"  linked to a channel: {len(linked):,}")
orphan = len(streams) - len(linked)
print(f"  orphans (no channel): {orphan:,}")
print("  sample linked:", {k: v for k, v in linked[0].items()})
https_ct = sum(1 for s in linked if s["url"].startswith("https"))
print(f"  linked https: {https_ct:,} / {len(linked):,}")
qual = Counter(s.get("quality") for s in linked)
print("  qualities:", qual.most_common(10))
labels = Counter(l for s in linked for l in (s.get("labels") or []))
print("  labels:", labels.most_common(10))
ua = sum(1 for s in linked if s.get("user_agent"))
ref = sum(1 for s in linked if s.get("referrer"))
print(f"  need UA: {ua:,}, need referrer: {ref:,}")
per_ch = Counter(s["channel"] for s in linked)
print(f"  channels with >=1 stream: {len(per_ch):,}")
print("  streams-per-channel dist:", Counter(min(v, 10) for v in per_ch.values()).most_common())

# ---- logos.json ----
logos = json.load(open(f"{BASE}/logos.json"))
print(f"\nlogos.json: {len(logos):,} entries")
print("  keys:", list(logos[0].keys()))
print("  sample:", logos[0])
lch = set(l["channel"] for l in logos)
print(f"  distinct channels with logos: {len(lch):,}")

# ---- Free-TV playlist ----
raw = open(f"{BASE}/freetv.m3u", encoding="utf-8", errors="replace").read()
tvg_ids = re.findall(r'tvg-id="([^"]*)"', raw)
groups = re.findall(r'group-title="([^"]*)"', raw)
urls = re.findall(r"^(?!#)(.+)$", raw, flags=re.M)
print(f"\nfreetv.m3u: {len(urls):,} entries, {len([t for t in tvg_ids if t]):,} with tvg-id")
print("  tvg-id samples:", [t for t in tvg_ids if t][:8])
print("  groups:", Counter(groups).most_common(12))
overlap = sum(1 for t in set(t for t in tvg_ids if t) if t in {c["id"] for c in channels})
print(f"  distinct tvg-ids overlapping iptv-org channel ids: {overlap:,}")

# ---- countries.json ----
countries = json.load(open(f"{BASE}/countries.json"))
print(f"\ncountries.json: {len(countries)} — sample:", countries[0])

# ---- languages.json ----
langs = json.load(open(f"{BASE}/languages.json"))
print(f"languages.json: {len(langs)} — sample:", langs[0])

# ---- categories.json ----
cats = json.load(open(f"{BASE}/categories.json"))
print(f"categories.json: {len(cats)} — sample:", cats[:3])
