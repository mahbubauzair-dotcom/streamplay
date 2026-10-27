#!/usr/bin/env python3
"""TMDB enrichment for StreamPlay — real synopses for the publishable catalog.

Why: the source IPTV playlist carries no synopsis field, so every public
detail page ships a fact-only description flagged "needs editorial review".
TMDB provides real, attributed overviews. This script runs in the DAILY sync
workflow (never at request time): it matches pending eligible titles against
TMDB with STRICT title+year rules and merges results into the committed
cache data/tmdb/enrich.json, which the build bakes into the registry.

Match policy (deliberately strict — a wrong synopsis is worse than none):
  movie : exact release-year match AND normalized-title similarity >= 0.85
  series: similarity >= 0.92 AND (no catalog year OR |tmdb_year - year| <= 1)

Budget: TMDB_API_KEY env required (skip cleanly without it); --cap limits
lookups per run (default 1200 ~ 10 min at <50 req/10s). Results merge into
the existing cache — idempotent, resumable, no duplicated work.

Usage: python3 scripts/enrich_tmdb.py [--cap 1200]
"""
import argparse
import difflib
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TITLES = os.path.join(ROOT, "data", "tmdb", "titles.json")
CACHE = os.path.join(ROOT, "data", "tmdb", "enrich.json")
API = "https://api.themoviedb.org/3"
MAX_YEAR = datetime.now(timezone.utc).year + 1
MAX_OVERVIEW_CHARS = 700


def norm(name: str) -> str:
    n = name.lower()
    n = re.sub(r"[^\w\s]", " ", n, flags=re.UNICODE)
    return re.sub(r"\s+", " ", n).strip()


def clean_overview(text: str) -> str | None:
    if not text:
        return None
    t = re.sub(r"\s+", " ", text.replace("\r", " ").replace("\n", " ")).strip()
    if len(t) < 40:  # TMDB placeholders like "No overview yet." — not useful
        return None
    return t[:MAX_OVERVIEW_CHARS].rsplit(" ", 1)[0] + ("…" if len(t) > MAX_OVERVIEW_CHARS else "")


def tmdb_get(path: str, params: dict, key: str, retries: int = 3):
    url = f"{API}{path}?api_key={key}&" + urllib.parse.urlencode(params)
    for attempt in range(1, retries + 1):
        req = urllib.request.Request(url, headers={"User-Agent": "streamplay-enrich/1.0", "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            if e.code == 429:  # rate limited — back off and honor Retry-After
                delay = int(e.headers.get("Retry-After", "5"))
                time.sleep(delay)
                continue
            if e.code == 404:
                return None
            time.sleep(2 * attempt)
        except Exception:
            time.sleep(2 * attempt)
    return None


def match_movie(item, key) -> dict | None:
    data = tmdb_get("/search/movie", {"query": item["name"], "year": item["year"]}, key)
    for r in (data or {}).get("results", [])[:3]:
        rd = (r.get("release_date") or "")[:4]
        if rd == str(item["year"]):
            sim = difflib.SequenceMatcher(None, norm(item["name"]), norm(r.get("title") or "")).ratio()
            if sim >= 0.85:
                ov = clean_overview(r.get("overview"))
                if ov:
                    return {"overview": ov, "tmdb": r["id"], "match": f"movie y{rd} sim{sim:.2f}"}
    return None


def match_series(item, key) -> dict | None:
    params = {"query": item["name"]}
    if item.get("year"):
        params["first_air_date_year"] = item["year"]
    data = tmdb_get("/search/tv", params, key)
    for r in (data or {}).get("results", [])[:3]:
        rd = (r.get("first_air_date") or "")[:4]
        sim = difflib.SequenceMatcher(None, norm(item["name"]), norm(r.get("name") or "")).ratio()
        if sim < 0.92:
            continue
        if item.get("year") and rd and abs(int(rd) - int(item["year"])) > 1:
            continue
        ov = clean_overview(r.get("overview"))
        if ov:
            return {"overview": ov, "tmdb": r["id"], "match": f"tv y{rd or '?'} sim{sim:.2f}"}
    return None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--cap", type=int, default=1200)
    ap.add_argument("--retry-misses", action="store_true",
                    help="re-attempt entries previously recorded as no-match")
    args = ap.parse_args()

    key = os.environ.get("TMDB_API_KEY", "")
    if not key:
        print("TMDB_API_KEY not set — enrichment skipped (cache unchanged)")
        return
    if not os.path.exists(TITLES):
        sys.exit("data/tmdb/titles.json missing — run scripts/export_tmdb_titles.mjs first")

    with open(TITLES) as f:
        titles = json.load(f)["titles"]
    cache = {}
    if os.path.exists(CACHE):
        with open(CACHE) as f:
            cache = json.load(f)

    # pending = eligible titles with no cache entry (no-matches are recorded
    # so junk titles never burn budget again; --retry-misses re-attempts them)
    if args.retry_misses:
        for k, v in list(cache.items()):
            if v.get("match") == "no-match":
                del cache[k]
    pending = [t for t in titles if f"{t['kind']}/{t['id']}" not in cache]
    todo = pending[: args.cap]
    print(f"eligible={len(titles)} cached={len(cache)} pending={len(pending)} run_budget={len(todo)}")

    hits = 0
    started = time.time()
    for i, item in enumerate(todo):
        if item["year"] is not None and not (1900 <= item["year"] <= MAX_YEAR):
            cache[f"{item['kind']}/{item['id']}"] = {"overview": None, "match": "implausible-year"}
            continue
        m = match_movie(item, key) if item["kind"] == "movie" else match_series(item, key)
        cache[f"{item['kind']}/{item['id']}"] = m if m else {"overview": None, "match": "no-match"}
        if m:
            hits += 1
        if (i + 1) % 100 == 0:
            print(f"  {i + 1}/{len(todo)} — matched {hits} ({time.time() - started:.0f}s)")
        time.sleep(0.22)  # stay under ~50 req/10s (free tier)

    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    with open(CACHE, "w") as f:
        json.dump(cache, f, ensure_ascii=False, separators=(",", ":"))
    print(f"DONE: +{hits} matches, cache={len(cache)} entries in {time.time() - started:.0f}s")


if __name__ == "__main__":
    main()
