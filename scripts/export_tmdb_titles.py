#!/usr/bin/env python3
"""Export the registry-eligible movie/series titles for TMDB enrichment.

The eligibility gates here MIRROR src/lib/seo/registry.ts exactly (same
dedupe ranking, same poster/year/length/quality gates) so the enrichment
cache only ever covers titles that are actually publishable.

Output: data/tmdb/titles.json (derived — gitignored, regenerated each run;
data/tmdb/enrich.json is the committed cache).

Usage: python3 scripts/export_tmdb_titles.py
(pure stdlib — runs in CI without installing node native modules)
"""
import json
import os
import sqlite3
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB = os.path.join(ROOT, "data", "zeo", "zeo.db")
OUT = os.path.join(ROOT, "data", "tmdb", "titles.json")
MAX_YEAR = datetime.now(timezone.utc).year + 1

db = sqlite3.connect(DB)
db.row_factory = sqlite3.Row

movie_rows = db.execute(
    """
    WITH base AS (
       SELECT id, name, year, quality, lang, cat, ext, logo,
         ROW_NUMBER() OVER (
           PARTITION BY sort, year
           ORDER BY CASE ext WHEN 'mp4' THEN 0 WHEN 'mkv' THEN 1 ELSE 2 END,
                    CASE lang WHEN 'EN' THEN 0 ELSE 1 END,
                    CASE WHEN logo != '' THEN 0 ELSE 1 END,
                    id DESC
         ) AS rn,
         MAX(CASE WHEN quality IS NOT NULL AND quality != '' THEN quality END) OVER (PARTITION BY sort, year) AS best_quality
       FROM movies
     )
     SELECT id, name, year FROM base
     WHERE rn = 1 AND logo != '' AND year IS NOT NULL AND year BETWEEN 1900 AND ?
       AND LENGTH(TRIM(name)) >= 2 AND best_quality IS NOT NULL
    """,
    (MAX_YEAR,),
).fetchall()

series_rows = db.execute(
    """
    SELECT id, name, year FROM series
    WHERE logo != '' AND eps > 0 AND year IS NOT NULL AND year BETWEEN 1900 AND ?
      AND LENGTH(TRIM(name)) >= 3
    """,
    (MAX_YEAR,),
).fetchall()

titles = [
    {"kind": "movie", "id": r["id"], "name": r["name"], "year": r["year"]} for r in movie_rows
] + [
    {"kind": "series", "id": r["id"], "name": r["name"], "year": r["year"]} for r in series_rows
]

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w") as f:
    json.dump({"exportedAt": datetime.now(timezone.utc).isoformat(), "titles": titles}, f, separators=(",", ":"))
print(f"exported {len(movie_rows)} movies + {len(series_rows)} series -> {OUT}")
