#!/usr/bin/env python3
"""
Merge Xtream Codes (Geo IPTV) LIVE channels into the StreamPlay catalog.

Input : Xtream player_api dumps:
          --cats  get_live_categories JSON  (list of {category_id, category_name})
          --live  get_live_streams    JSON  (list of stream dicts)
        Fresh dumps can be produced with scripts/fetch_xtream_dump.sh (env:
        XTREAM_HOST / XTREAM_USER / XTREAM_PASS) — credentials NEVER enter the
        repo; only the derived, credential-free catalog does.

Output: data/channels.json + data/meta.json updated in place (backup first).

Design rules (must match src/lib/xtream.ts on the server):
  - every merged source url is SYNTHETIC: http://xtream.live.internal/live/<stream_id>.m3u8
    (the stream-proxy resolves it to the real upstream using server-side env,
    so the Xtream host/username/password never reach the browser or the repo)
  - p:1 -> relay-only
  - channel id: pb-<stream_id>
  - country: null (International bucket, consistent with the current facet)
  - categories: mapped onto the existing 29 canonical slugs
  - adult content is dropped twice: by category name AND by channel-name regex
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import shutil
import sys
from collections import Counter
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
DATA = REPO / "data"

PUBLIC_BASE = "http://xtream.live.internal/live"

# ---- adult / content filters (defense in depth; current paid bouquet has none) ----
ADULT_RE = re.compile(
    r"\bxxx\b|porn|adult|18\+|for grown|erotic|playboy|brazzers|bangbros|hustler"
    r"|penthouse|venus\b|blue ?hustler|dorado ?xxx|private ?tv ?xxx",
    re.I,
)

# ---- Xtream category name -> canonical catalog slug -----------------------------
CATEGORY_RULES: list[tuple[re.Pattern, str]] = [
    (re.compile(r"\bxxx|adult|porn|18\+", re.I), "__drop__"),
    (re.compile(r"\bespn\b|super ?sport|cricket|football|soccer|sport|wwe|ufc|boxing|nba|nfl|nhl|mlb|f1|formula|motogp|tennis|rugby|golf|dazn|bein|sky ?sports|willow|ten ?sports|ptv ?sports", re.I), "sports"),
    (re.compile(r"\bnews\b|\babc\b|\bcnn\b|\bbbc\b|sky ?news|al ?jazeera|ary ?news|geo ?news|dawn|\bgnn\b|public ?tv|headlines", re.I), "news"),
    (re.compile(r"kids|cartoon|child|junior|baby|nick|disney|pogo|boomerang", re.I), "kids"),
    (re.compile(r"music|singer|mtv |\bb4u\b|9xm|ary ?music|bollywood ?music|mastii", re.I), "music"),
    (re.compile(r"movie|cinema|film|bollywood|hollywood|lollywood|kollywood|tollywood|24x7 ?movies|pictures", re.I), "movies"),
    (re.compile(r"series|drama|novela|telenovela|sitcom", re.I), "series"),
    (re.compile(r"documentar|discovery|nat ?geo|national ?geo|history|animal ?planet|bbc ?earth|wild", re.I), "documentary"),
    (re.compile(r"religious|islam|quran|qur'an|holycow|namaz|catholic|christian|gospel|hindu|bhakti|gurbani|buddh|jain|astral|peace ?tv|madani", re.I), "religious"),
    (re.compile(r"cartoon|animation|anime", re.I), "animation"),
    (re.compile(r"comedy", re.I), "comedy"),
    (re.compile(r"cooking|food|chef|recipe|kitchen", re.I), "cooking"),
    (re.compile(r"travel", re.I), "travel"),
    (re.compile(r"business|finance|bloomberg|cnbc ?world|market|economy", re.I), "business"),
    (re.compile(r"education|learn|science|discover", re.I), "education"),
    (re.compile(r"lifestyle|fashion|style|life ?style", re.I), "lifestyle"),
    (re.compile(r"weather", re.I), "weather"),
    (re.compile(r"shop|teleshop|qvc", re.I), "shop"),
    (re.compile(r"culture|heritage|art\b", re.I), "culture"),
    (re.compile(r"family|infotainment", re.I), "family"),
    (re.compile(r"entertain|24x7|general|variety|mix|exclusive|vip|pehub|world ?package|master", re.I), "entertainment"),
]

QUALITY_RULES: list[tuple[re.Pattern, str]] = [
    (re.compile(r"\b4k\b|2160p|uhd", re.I), "2160p"),
    (re.compile(r"\bfhd\b|1080p|1080i|full ?hd", re.I), "1080p"),
    (re.compile(r"\bhd\b|720p", re.I), "720p"),
    (re.compile(r"\bsd\b|576p|480p|360p|240p", re.I), "sd"),
]

VALID_SLUGS = {
    "general", "news", "entertainment", "religious", "music", "movies", "sports",
    "series", "kids", "documentary", "education", "culture", "legislative",
    "comedy", "lifestyle", "animation", "classic", "shop", "business", "outdoor",
    "travel", "cooking", "family", "public", "auto", "science", "weather",
    "relax", "interactive",
}


def map_categories(xt_name: str) -> list[str]:
    for pat, slug in CATEGORY_RULES:
        if pat.search(xt_name):
            if slug == "__drop__":
                return []
            return [slug if slug in VALID_SLUGS else "general"]
    return ["entertainment"]


def map_quality(name: str) -> str | None:
    for pat, q in QUALITY_RULES:
        if pat.search(name):
            return q
    return None


def clean_name(raw: str) -> str:
    n = re.sub(r"\s+", " ", raw or "").strip()
    n = n.strip("|·-–—_")  # leading separators some panels emit
    return n.strip()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--cats", required=True, help="get_live_categories JSON dump")
    ap.add_argument("--live", required=True, help="get_live_streams JSON dump")
    args = ap.parse_args()

    cats = json.loads(Path(args.cats).read_text())
    live = json.loads(Path(args.live).read_text())
    cat_name = {str(c["category_id"]): str(c["category_name"]) for c in cats}

    channels_path = DATA / "channels.json"
    meta_path = DATA / "meta.json"
    channels = json.loads(channels_path.read_text())
    meta = json.loads(meta_path.read_text())

    existing_ids = {c["id"] for c in channels}
    stats_added = 0
    stats_skipped_adult = 0
    stats_skipped_dup = 0
    new_logo_hosts: set[str] = set()

    for s in live:
        sid = str(s.get("stream_id", "")).strip()
        if not sid:
            continue
        cid = f"pb-{sid}"
        if cid in existing_ids:
            stats_skipped_dup += 1
            continue
        name = clean_name(str(s.get("name", "")))
        if not name:
            continue
        xt_cat = cat_name.get(str(s.get("category_id", "")), "")
        if ADULT_RE.search(name) or ADULT_RE.search(xt_cat):
            stats_skipped_adult += 1
            continue
        slugs = map_categories(xt_cat)
        if not slugs:
            stats_skipped_adult += 1
            continue
        quality = map_quality(name)
        logo = (str(s.get("stream_icon") or "").strip() or None)
        if logo:
            try:
                from urllib.parse import urlparse
                new_logo_hosts.add(urlparse(logo).hostname or "")
            except Exception:
                pass
        score = 30 + (10 if quality == "2160p" else 6 if quality == "1080p" else 3 if quality == "720p" else 0)
        channel = {
            "id": cid,
            "name": name,
            "country": None,
            "categories": slugs,
            "logo": logo,
            "quality": quality,
            "verified": 0,
            "score": score,
            "sources": [
                {
                    "u": f"{PUBLIC_BASE}/{sid}.m3u8",
                    "p": 1,
                    **({"q": quality} if quality else {}),
                }
            ],
        }
        channels.append(channel)
        existing_ids.add(cid)
        stats_added += 1

    # ---- recompute meta over the merged dataset -------------------------------
    cat_counts: Counter[str] = Counter()
    with_logo = 0
    verified = 0
    total_streams = 0
    https_streams = 0
    countries: set[str] = set()
    logo_hosts: set[str] = set(meta.get("logoHosts") or [])
    logo_hosts |= {h for h in new_logo_hosts if h}

    for c in channels:
        for slug in c.get("categories", []):
            cat_counts[slug] += 1
        if c.get("logo"):
            with_logo += 1
        if c.get("verified") == 1:
            verified += 1
        total_streams += len(c.get("sources", []))
        for s in c.get("sources", []):
            if str(s.get("u", "")).startswith("https://"):
                https_streams += 1
        if c.get("country"):
            countries.add(c["country"])

    meta["categories"] = [
        {**entry, "count": cat_counts.get(entry["id"], 0)}
        for entry in meta.get("categories", [])
    ]
    meta["logoHosts"] = sorted(logo_hosts)
    meta["stats"] = {
        **meta.get("stats", {}),
        "channels": len(channels),
        "verified": verified,
        "withLogo": with_logo,
        "streams": total_streams,
        "https": https_streams,
        "countries": len(countries),
        "categories": len(meta["categories"]),
    }
    meta["generatedAt"] = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")

    # ---- backup + write --------------------------------------------------------
    stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    bdir = DATA / f".backup-{stamp}"
    bdir.mkdir(exist_ok=True)
    shutil.copy2(channels_path, bdir / "channels.json")
    shutil.copy2(meta_path, bdir / "meta.json")

    channels_path.write_text(json.dumps(channels, ensure_ascii=False, separators=(",", ":")))
    meta_path.write_text(json.dumps(meta, ensure_ascii=False, indent=1))

    print(f"added={stats_added} skipped_adult={stats_skipped_adult} skipped_dup={stats_skipped_dup}")
    print(f"total_channels={len(channels)} total_size_MB={round(channels_path.stat().st_size / 1e6, 1)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
