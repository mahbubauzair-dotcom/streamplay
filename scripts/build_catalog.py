#!/usr/bin/env python3
"""
Curate the IPTV catalog from iptv-org API dumps + Free-TV verified playlist.

Inputs  (/home/z/my-project/repo-analysis):
  channels.json, streams.json, logos.json, countries.json, categories.json, freetv.m3u

Outputs (/home/z/my-project/data):
  channels.json  - curated channel catalog (score-ranked)
  meta.json      - countries/categories with counts, featured picks, stats
"""
import json
import re
import time
from collections import Counter, defaultdict

BASE = "/home/z/my-project/repo-analysis"
OUT = "/home/z/my-project/data"

QUALITY_POINTS = {
    "1080p": 8, "1080i": 5, "1440p": 9, "2160p": 10,
    "720p": 6, "576p": 3, "540p": 3, "504p": 3, "480p": 3, "360p": 2,
}

def norm_url(u: str) -> str:
    """Normalize URL for dedup (strip query noise + trailing slash)."""
    u = u.strip()
    u = re.sub(r"\|User-Agent=.*$", "", u)  # legacy pipes
    return u.rstrip("/")

def flag_of(code: str) -> str:
    if not code or len(code) != 2:
        return ""
    return chr(0x1F1E6 + ord(code[0]) - 65) + chr(0x1F1E6 + ord(code[1]) - 65)

def main() -> None:
    t0 = time.time()
    channels = json.load(open(f"{BASE}/channels.json"))
    streams = json.load(open(f"{BASE}/streams.json"))
    logos = json.load(open(f"{BASE}/logos.json"))
    countries = {c["code"]: c for c in json.load(open(f"{BASE}/countries.json"))}
    categories = {c["id"]: c for c in json.load(open(f"{BASE}/categories.json"))}

    # ---- Free-TV verified ids ----
    raw = open(f"{BASE}/freetv.m3u", encoding="utf-8", errors="replace").read()
    freetv_ids = {t for t in re.findall(r'tvg-id="([^"]*)"', raw) if t}
    freetv_urls = set()
    for line in raw.splitlines():
        line = line.strip()
        if line and not line.startswith("#"):
            freetv_urls.add(norm_url(line.split("|")[0]))

    # ---- streams by channel ----
    by_channel: dict[str, list] = defaultdict(list)
    for s in streams:
        if s.get("channel"):
            by_channel[s["channel"]].append(s)

    # ---- best logo per channel ----
    best_logo: dict[str, tuple[int, str]] = {}
    for l in logos:
        if not l.get("channel") or not l.get("url"):
            continue
        rank = (1 if l.get("in_use") else 0) * 100_000 + (l.get("width") or 0)
        cur = best_logo.get(l["channel"])
        if cur is None or rank > cur[0]:
            best_logo[l["channel"]] = (rank, l["url"])

    # ---- build catalog ----
    catalog = []
    for ch in channels:
        cid = ch["id"]
        srcs = by_channel.get(cid)
        if not srcs:
            continue
        if ch.get("is_nsfw"):
            continue
        if ch.get("closed"):
            continue

        # rank + dedupe sources
        seen, ranked = set(), []
        for s in srcs:
            url = norm_url(s["url"])
            if url in seen or not url.startswith("http"):
                continue
            seen.add(url)
            is_https = url.startswith("https")
            tags = []
            if "Not 24/7" in (s.get("labels") or []):
                tags.append("not247")
            if "Geo-blocked" in (s.get("labels") or []):
                tags.append("geo")
            needs_proxy = 0 if is_https else 1
            if s.get("user_agent") or s.get("referrer"):
                needs_proxy = 1
            score = (
                (8 if is_https else 0)
                + QUALITY_POINTS.get(s.get("quality") or "", 1)
                - 4 * (1 if "not247" in tags else 0)
                - 3 * (1 if "geo" in tags else 0)
            )
            rec = {"u": s["url"], "p": needs_proxy}
            if s.get("quality"):
                rec["q"] = s["quality"]
            if s.get("user_agent"):
                rec["ua"] = s["user_agent"]
            if s.get("referrer"):
                rec["rf"] = s["referrer"]
            if tags:
                rec["t"] = tags
            ranked.append((score, rec, is_https))
        ranked.sort(key=lambda x: x[0], reverse=True)
        sources = [r[1] for r in ranked[:4]]
        if not sources:
            continue
        any_https = any(r[2] for r in ranked[:4])
        best_q = next((r[1].get("q") for r in ranked if r[1].get("q")), None)

        logo = (best_logo.get(cid) or (0, None))[1]
        verified = cid in freetv_ids or any(
            norm_url(r[1]["u"]) in freetv_urls for r in ranked[:4]
        )

        score = 0
        if verified:
            score += 45
        if logo:
            score += 12
        if any_https:
            score += 8
        score += QUALITY_POINTS.get(best_q or "", 1)
        score += min(len(sources) - 1, 3) * 3

        cc = ch.get("country") or ""
        country = countries.get(cc)
        catalog.append({
            "id": cid,
            "name": ch["name"].strip(),
            "country": cc or None,
            "categories": ch.get("categories") or [],
            "logo": logo,
            "quality": best_q,
            "verified": 1 if verified else 0,
            "score": score,
            "sources": sources,
            "_cname": country["name"] if country else cc,
        })

    # stable order: score desc, then name
    catalog.sort(key=lambda c: (-c["score"], c["name"].lower()))

    # ---- meta: counts ----
    cc_counts = Counter(c["country"] for c in catalog if c["country"])
    cat_counts = Counter(cat for c in catalog for cat in c["categories"])
    meta_countries = sorted(
        (
            {"code": code, "name": countries[code]["name"], "flag": countries[code].get("flag") or flag_of(code), "count": n}
            for code, n in cc_counts.items() if code in countries
        ),
        key=lambda x: (-x["count"], x["name"]),
    )
    meta_countries.append({
        "code": "INT", "name": "International",
        "flag": "🛰️", "count": sum(1 for c in catalog if not c["country"]),
    })
    meta_categories = sorted(
        (
            {"id": cid, "name": categories[cid]["name"], "description": categories[cid].get("description", ""), "count": n}
            for cid, n in cat_counts.items() if cid in categories
        ),
        key=lambda x: (-x["count"], x["name"]),
    )

    # ---- featured picks for hero (hand-picked well-known global channels) ----
    featured_ids_pref = [
        "BloombergTV.us", "EuronewsEnglish.fr", "NHKWorldJapan.jp",
        "ABCNewsLive.us", "ArirangTV.kr", "AlJazeeraDocumentary.qa",
        "France24.fr", "TRTWorld.tr", "Tastemade.us", "RedBullTV.at",
        "CNAInternational.sg", "NasaTV.mk",
    ]
    by_id = {c["id"]: c for c in catalog}
    featured = [by_id[i] for i in featured_ids_pref if i in by_id and by_id[i]["logo"]]
    featured_ids = [c["id"] for c in featured[:10]]

    # ---- strip private helper fields ----
    for c in catalog:
        c.pop("_cname", None)

    stats = {
        "channels": len(catalog),
        "verified": sum(1 for c in catalog if c["verified"]),
        "withLogo": sum(1 for c in catalog if c["logo"]),
        "streams": sum(len(c["sources"]) for c in catalog),
        "https": sum(1 for c in catalog for s in c["sources"] if not s["p"]),
        "countries": len(cc_counts),
        "categories": len(cat_counts),
    }

    meta = {
        "countries": meta_countries,
        "categories": meta_categories,
        "featured": featured_ids,
        "stats": stats,
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }

    import os
    os.makedirs(OUT, exist_ok=True)
    json.dump(catalog, open(f"{OUT}/channels.json", "w"), separators=(",", ":"), ensure_ascii=False)
    json.dump(meta, open(f"{OUT}/meta.json", "w"), separators=(",", ":"), ensure_ascii=False)

    size_mb = os.path.getsize(f"{OUT}/channels.json") / 1e6
    print(f"catalog: {stats['channels']:,} channels ({size_mb:.1f} MB)")
    print(f"  verified: {stats['verified']:,} | with logo: {stats['withLogo']:,}")
    print(f"  sources: {stats['streams']:,} (https: {stats['https']:,})")
    print(f"  countries: {stats['countries']} | categories: {stats['categories']}")
    print(f"  featured: {featured_ids}")
    top = [(c['name'], c['score']) for c in catalog[:8]]
    print("  top-ranked:", top)
    print(f"done in {time.time()-t0:.1f}s")

if __name__ == "__main__":
    main()
