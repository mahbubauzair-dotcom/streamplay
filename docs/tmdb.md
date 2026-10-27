# TMDB Enrichment — Real Synopses for StreamPlay

**Decision (2026-10-27): ADOPTED**, in a deliberately scoped form.

## Why

The source IPTV playlist carries no synopsis field — every public detail page
shipped a fact-only description ("needs editorial review" honesty warning).
TMDB provides real, attributed overviews, which upgrades:

- SEO: meta descriptions become real synopses ("Based on the true story of
  IPS officer Manoj Kumar Sharma, 12th Fail … Watch 12th Fail (2023) on
  StreamPlay.")
- Pages: an "Overview" block with attribution on every enriched detail page
- Honesty: provenance is explicit — `synopsis from TMDB (third-party
  metadata, attributed on the page)` replaces the editorial-review flag for
  enriched titles

## Why this design is safe

- **Zero runtime API calls** — pages never touch TMDB at request time. The
  cache (`data/tmdb/enrich.json`) is filled by the daily GitHub Action and
  committed; the build bakes it into the registry.
- **Rate-limit proof** — strict budget (`--cap 1200`/run ≈ 10 min at under
  50 req/10s, free tier). The full eligible set (≈7,000 titles) completes in
  about 6 daily runs; after that only new titles are matched.
- **Wrong-synopsis protection** — strict matching: movies need an exact year
  + ≥0.85 title similarity; series need ≥0.92 similarity + year within 1.
  A wrong synopsis is worse than none, so misses are recorded and skipped
  (re-attempt manually with `--retry-misses`).
- **Attribution compliance** — every enriched page renders: "Synopsis
  provided by TMDB (themoviedb.org). This product uses the TMDB API but is
  not endorsed or certified by TMDB."
- **Key hygiene** — `TMDB_API_KEY` lives only in GitHub Actions secrets and
  server-side use; it is never in the client bundle.

## Files

| File | Role |
| ---- | ---- |
| `scripts/export_tmdb_titles.py` | exports the eligible set (mirrors registry gates) |
| `scripts/enrich_tmdb.py` | matches + merges into the cache (daily, budgeted) |
| `data/tmdb/enrich.json` | committed cache: `movie/<id>` / `series/<id>` → overview |
| `src/lib/seo/registry.ts` | reads the cache at build; attaches `tmdbOverview` |
| `.github/workflows/daily-sync.yml` | runs export + enrich + commit after the catalog sync |

## Operations

- Runs automatically daily after the catalog sync (needs the `TMDB_API_KEY`
  repo secret — already configured).
- Manual top-up: Actions → daily-catalog-sync → Run workflow, or locally:
  `python3 scripts/export_tmdb_titles.py && TMDB_API_KEY=… python3 scripts/enrich_tmdb.py --cap 1200`
- Re-attempt misses: append `--retry-misses`.
- The cache only covers the publishable slice; catalog growth is handled by
  the daily run automatically.
