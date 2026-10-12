#!/usr/bin/env python3
"""Compare StreamPlay catalog against today's iptv-org API snapshot."""
import json, re, urllib.request

API = "https://iptv-org.github.io/api/"

def fetch(name):
    req = urllib.request.Request(API + name, headers={"User-Agent": "streamplay-check"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode())

def norm(s):
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())

print("downloading upstream snapshots ...")
up_channels = fetch("channels.json")
up_streams = fetch("streams.json")
print(f"upstream today: channels={len(up_channels)} streams={len(up_streams)}")

ours = json.load(open("/home/z/my-project/data/channels.json"))
our_list = ours if isinstance(ours, list) else ours.get("channels", [])
our_ids = [c["id"] for c in our_list]
our_id_set = set(our_ids)
print(f"our catalog: {len(our_list)} channels")

up_ids = {c["id"] for c in up_channels}
up_by_id = {c["id"]: c for c in up_channels}

still_up = [i for i in our_ids if i in up_ids]
gone = [i for i in our_ids if i not in up_ids]
new_up = [i for i in up_ids if i not in up_ids and False]  # placeholder
brand_new = up_ids - our_id_set
print(f"still upstream: {len(still_up)} ({100*len(still_up)/len(our_ids):.1f}%)")
print(f"removed upstream since our snapshot: {len(gone)}")

# stream-level: how many of our channels still have >=1 stream upstream
up_stream_channels = {s["channel"] for s in up_streams if s.get("channel")}
ours_with_streams = [i for i in our_ids if i in up_stream_channels]
print(f"our channels with >=1 upstream stream today: {len(ours_with_streams)} ({100*len(ours_with_streams)/len(our_ids):.1f}%)")
print(f"brand-new upstream channels not in our catalog: {len(brand_new)}")

# sample of removed ones (we keep serving them today)
sample_gone = [i for i in gone][:8]
cmap = {c["id"]: c.get("name", "") for c in our_list}
print("sample removed ids:", [(i, cmap.get(i, "?")) for i in sample_gone])

# name-level duplicates check for merge safety
our_names = {norm(c.get("name")) for c in our_list}
overlap_new = 0
for i in list(brand_new)[:2000]:
    n = norm(up_by_id.get(i, {}).get("name", ""))
    if n and n in our_names:
        overlap_new += 1
print(f"new channels whose name already exists in ours (dupes): {overlap_new} (of first 2000 sampled)")
