#!/usr/bin/env python3
"""
Merge the Free-TV Player catalog (extracted from owner's index.html, generated
2026-10-13 from Free-TV 2,080 + iptv-org 17,968 entries) into StreamPlay's
data/channels.json.

Rules:
- Existing channels keep their id/name/logo/score (favorites + URLs stable).
- New stream URLs are added as sources (dedup by normalized URL, cap 6,
  re-ranked https-first).
- Unmatched identities become NEW channels with the same schema + scoring
  formula as scripts/build_catalog.py.
- verified=1 only for Free-TV-list identities (owner's curated quality list).
- No fabrication: only fields present in the source data are used.
- Adult/NSFW: none present in source (audited); not247/geo tagged + penalized.

Inputs:  data/channels.json, scripts/freetv_channels_buckets.json,
         scripts/freetv_catalog_extracted.json (country names/flags)
Outputs: data/channels.json, data/meta.json
"""
import gzip
import json
import re
import time
from collections import Counter, defaultdict
from urllib.parse import urlparse

BASE = "/home/z/my-project"
QUALITY_POINTS = {
    "1080p": 8, "1080i": 5, "1440p": 9, "2160p": 10,
    "720p": 6, "576p": 3, "540p": 3, "504p": 3, "480p": 3, "360p": 2,
}
CATEGORY_IDS = {
    "animation", "auto", "business", "classic", "comedy", "cooking", "culture",
    "documentary", "education", "entertainment", "family", "general", "kids",
    "legislative", "lifestyle", "movies", "music", "news", "outdoor", "relax",
    "religious", "series", "science", "shop", "sports", "travel", "weather",
}
CAT_BUCKET_MAP = {  # cat-zz_<cat>_<lang> bucket keys -> category id
    "documentaries": "documentary", "movies": "movies", "music": "music",
    "news": "news", "sports": "sports", "kids": "kids",
}
MAX_SOURCES = 6


def norm_url(u: str) -> str:
    u = (u or "").strip()
    u = re.sub(r"\|User-Agent=.*$", "", u)
    return u.rstrip("/")


def qpoints(q):
    return QUALITY_POINTS.get(q or "", 1)


def quality_of(name: str):
    m = re.search(r"\((\d{3,4}[pi])\)\s*$", name or "")
    return m.group(1) if m else None


def clean_name(name: str):
    n = re.sub(r"\s*\((\d{3,4}[pi])\)\s*$", "", name or "").strip()
    n = re.sub(r"\s*\[(Not 24/7|Geo-blocked[^\]]*)\]\s*$", "", n).strip()
    return n


def identity_key(tvg_id: str, name: str, country: str):
    if tvg_id:
        base = tvg_id.split("@")[0]
        if re.fullmatch(r".+\.[a-z]{2}", base):
            return base
    slug = re.sub(r"[^a-z0-9]+", "", (name or "").lower())
    return f"{slug}.{(country or 'xx').lower()}" if slug else None


def source_rank(rec):
    return (
        (8 if not rec.get("p") else 0)
        + qpoints(rec.get("q"))
        - 4 * (1 if "not247" in (rec.get("t") or []) else 0)
        - 3 * (1 if "geo" in (rec.get("t") or []) else 0)
    )


def make_source(e):
    url = e.get("u") or ""
    if not url.startswith("http"):
        return None
    tags = []
    blob = (e.get("r") or "") + " " + " ".join(e.get("t") or [])
    if "Not 24/7" in blob or "not247" in (e.get("t") or []):
        tags.append("not247")
    if "Geo-blocked" in blob or "geo" in (e.get("t") or []):
        tags.append("geo")
    rec = {"u": url, "p": 0 if url.startswith("https") else 1}
    q = e.get("q") or quality_of(e.get("n") or "")
    if q:
        rec["q"] = q
    if tags:
        rec["t"] = tags
    return rec


def main():
    t0 = time.time()
    catalog = json.load(open(f"{BASE}/data/channels.json"))
    buckets = json.load(gzip.open(f"{BASE}/scripts/freetv_channels_buckets.json.gz"))
    ftcat = json.load(open(f"{BASE}/scripts/freetv_catalog_extracted.json"))
    country_names = {c["code"]: c["name"] for c in ftcat["countries"]}

    by_id = {c["id"]: c for c in catalog}
    existing_urls = {norm_url(s["u"]) for c in catalog for s in c["sources"]}
    existing_names = {
        (re.sub(r"[^a-z0-9]+", "", c["name"].lower()), (c.get("country") or "").lower())
        for c in catalog
    }

    entries = []
    for key, arr in buckets.items():
        if key.startswith("cat-"):
            cat = None
            for frag, cid in CAT_BUCKET_MAP.items():
                if f"_{frag}_" in key:
                    cat = cid
                    break
            for e in arr:
                e["_cat"] = cat
            entries.extend(arr)
        else:
            for e in arr:
                e["_cat"] = None
            entries.extend(arr)
    print(f"source entries: {len(entries):,}")

    # group by identity
    groups = defaultdict(list)
    for e in entries:
        cc = (e.get("c") or "").upper()
        ident = identity_key(e.get("id"), clean_name(e.get("n") or ""), cc)
        if not ident:
            continue
        groups[ident].append(e)

    stats = {
        "new_urls": 0, "dup_urls": 0, "src_added_existing": 0,
        "new_channels": 0, "new_ftv": 0,
    }
    for ident, es in groups.items():
        srcs = []
        for e in es:
            r = make_source(e)
            if not r:
                continue
            nu = norm_url(r["u"])
            if nu in existing_urls or any(norm_url(x["u"]) == nu for x in srcs):
                stats["dup_urls"] += 1
                continue
            srcs.append(r)
        if not srcs:
            continue

        if ident in by_id:  # ---- existing channel: append sources ----
            ch = by_id[ident]
            merged = ch["sources"] + srcs
            seen = set()
            uniq = []
            for s in merged:
                nu = norm_url(s["u"])
                if nu in seen:
                    continue
                seen.add(nu)
                uniq.append(s)
            uniq.sort(key=source_rank, reverse=True)
            ch["sources"] = uniq[:MAX_SOURCES]
            if any(e.get("s") == "ftv" for e in es) and not ch.get("verified"):
                ch["verified"] = 1
                ch["score"] = ch.get("score", 0) + 45
            stats["src_added_existing"] += len(uniq[:MAX_SOURCES]) - len(ch["sources"]) + len(srcs)
            for s in srcs:
                existing_urls.add(norm_url(s["u"]))
            continue

        # ---- new channel candidate ----
        rep = es[0]
        cc = (rep.get("c") or "").upper() or None
        name = clean_name(rep.get("n") or "") or ident.rsplit(".", 1)[0]
        if len(name) < 2:
            continue
        nkey = (re.sub(r"[^a-z0-9]+", "", name.lower()), (cc or "").lower())
        if nkey in existing_names:
            # same name+country exists under a different id -> treat as source donor
            target = next(
                (c for c in catalog
                 if re.sub(r"[^a-z0-9]+", "", c["name"].lower()) == nkey[0]
                 and (c.get("country") or "").lower() == nkey[1]),
                None,
            )
            if target is not None:
                merged = target["sources"] + srcs
                seen, uniq = set(), []
                for s in merged:
                    nu = norm_url(s["u"])
                    if nu in seen:
                        continue
                    seen.add(nu)
                    uniq.append(s)
                uniq.sort(key=source_rank, reverse=True)
                target["sources"] = uniq[:MAX_SOURCES]
                if any(e.get("s") == "ftv" for e in es) and not target.get("verified"):
                    target["verified"] = 1
                    target["score"] = target.get("score", 0) + 45
                for s in srcs:
                    existing_urls.add(norm_url(s["u"]))
            continue

        is_ftv = any(e.get("s") == "ftv" for e in es)
        logo = next((e.get("l") for e in es if e.get("l")), None)
        cats = set()
        for e in es:
            if e.get("_cat"):
                cats.add(e["_cat"])
        if not cats:
            cats.add("general")
        cats = sorted(cats)
        srcs.sort(key=source_rank, reverse=True)
        srcs = srcs[:MAX_SOURCES]
        for s in srcs:
            existing_urls.add(norm_url(s["u"]))
        any_https = any(not s["p"] for s in srcs)
        best_q = next((s.get("q") for s in srcs if s.get("q")), None)
        score = 0
        if is_ftv:
            score += 45
        if logo:
            score += 12
        if any_https:
            score += 8
        score += qpoints(best_q)
        score += min(len(srcs) - 1, 3) * 3
        catalog.append({
            "id": ident,
            "name": name,
            "country": cc,
            "categories": cats,
            "logo": logo,
            "quality": best_q,
            "verified": 1 if is_ftv else 0,
            "score": score,
            "sources": srcs,
        })
        existing_names.add(nkey)
        stats["new_channels"] += 1
        stats["new_ftv"] += 1 if is_ftv else 0
        stats["new_urls"] += len(srcs)

    catalog.sort(key=lambda c: (-c["score"], c["name"].lower()))

    # ---- meta.json ----
    countries = {c["code"]: c for c in ftcat["countries"]}
    cc_counts = Counter(c["country"] for c in catalog if c["country"])
    cat_counts = Counter(cat for c in catalog for cat in c["categories"])
    meta_countries = sorted(
        (
            {"code": code, "name": countries[code]["name"], "flag": countries[code].get("flag") or "", "count": n}
            for code, n in cc_counts.items() if code in countries
        ),
        key=lambda x: (-x["count"], x["name"]),
    )
    meta_countries.append({
        "code": "INT", "name": "International",
        "flag": "\U0001F6F0\uFE0F", "count": sum(1 for c in catalog if not c["country"]),
    })
    FALLBACK_CAT_NAMES = {
        "general": "General", "news": "News", "movies": "Movies", "music": "Music",
        "sports": "Sports", "kids": "Kids", "documentary": "Documentary",
    }
    meta_categories = sorted(
        (
            {"id": cid, "name": FALLBACK_CAT_NAMES.get(cid, cid.title()), "description": "", "count": n}
            for cid, n in cat_counts.items()
        ),
        key=lambda x: (-x["count"], x["name"]),
    )

    # logo hosts allowlist (consumed by /api/logo-proxy) — every host a catalog logo may come from
    logo_hosts = sorted({
        (urlparse(c["logo"]).hostname or "").lower()
        for c in catalog if c.get("logo")
    } - {""})

    # language counts from channel langs (ISO-639-3; names via committed map)
    # keep languages with a meaningful count (>= 15 channels) — same policy as
    # scripts/enrich_languages.py so the UI filter stays clean
    lang_names = json.load(open(f"{BASE}/scripts/lang_names.json"))
    lang_counts = Counter(code for c in catalog for code in (c.get("langs") or []))
    meta_languages = sorted(
        (
            {"code": code, "name": lang_names.get(code, code), "count": n}
            for code, n in lang_counts.items() if n >= 15
        ),
        key=lambda x: (-x["count"], x["name"]),
    )
    featured_ids_pref = [
        "BloombergTV.us", "EuronewsEnglish.fr", "NHKWorldJapan.jp",
        "ABCNewsLive.us", "ArirangTV.kr", "AlJazeeraDocumentary.qa",
        "France24.fr", "TRTWorld.tr", "Tastemade.us", "RedBullTV.at",
        "CNAInternational.sg", "NasaTV.mk",
    ]
    by_id2 = {c["id"]: c for c in catalog}
    featured = [by_id2[i] for i in featured_ids_pref if i in by_id2 and by_id2[i]["logo"]]

    stats_out = {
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
        "featured": [c["id"] for c in featured[:10]],
        "stats": stats_out,
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "logoHosts": logo_hosts,
        "languages": meta_languages,
    }

    json.dump(catalog, open(f"{BASE}/data/channels.json", "w"), separators=(",", ":"), ensure_ascii=False)
    json.dump(meta, open(f"{BASE}/data/meta.json", "w"), separators=(",", ":"), ensure_ascii=False)

    eligible = sum(
        1 for c in catalog
        if c.get("verified") and c.get("logo") and c.get("categories")
        and len(c["name"]) >= 3
    )
    print(f"merge stats: {stats}")
    print(f"catalog: {stats_out['channels']:,} channels ({stats_out['streams']:,} sources)")
    print(f"  verified: {stats_out['verified']:,} | withLogo: {stats_out['withLogo']:,}")
    print(f"  registry-eligible channels (verified+logo+cat): {eligible:,}")
    print(f"  countries: {stats_out['countries']} | categories: {stats_out['categories']}")
    import os
    print(f"  channels.json size: {os.path.getsize(f'{BASE}/data/channels.json')/1e6:.1f} MB")
    print(f"done in {time.time()-t0:.1f}s")


if __name__ == "__main__":
    main()
