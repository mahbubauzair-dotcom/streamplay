# Daily IPTV Catalog Sync — Setup Guide

Every day, any **movie / web series / drama** added to the IPTV panel is
automatically synced to StreamPlay — no manual rebuilds, no manual deploys.

## How it works

```
IPTV panel (Xtream)                 GitHub Actions (daily 21:30 UTC)
  m3u_plus playlist  ──fetch──▶  rebuild data/zeo/zeo.db
                                   ├── sanity floors (partial-outage guard)
                                   ├── gzip -> data/zeo/zeo.db.gz
                                   └── commit + push to main
                                            │
                                            ▼
                                 Vercel auto-deploys the fresh catalog
                                 (movies / webseries / drama pages update)
```

The workflow lives at `.github/workflows/daily-sync.yml`. It also supports a
manual run: **GitHub repo → Actions → daily-catalog-sync → Run workflow**.

The IPTV panel rotates lines (they expire independently), so the workflow
probes all seven lines and uses the **longest-expiry Active line as primary,
the next as automatic fallback** (`XTREAM_USER`/`XTREAM_PASS` +
`XTREAM_USER_2`/`XTREAM_PASS_2` — set by `scripts/set_github_secrets.py`).
After the catalog sync, the same workflow runs the **TMDB enrichment** pass
(see docs/tmdb.md) — real synopses flow into the build cache.

Safety rails built in:

- **3 fetch retries** with size + `#EXTM3U` header validation.
- **Sanity floors** — a build whose movie/series/episode counts fall below
  ~80% of the known baseline is refused (protects the public catalog when the
  provider returns a partial playlist). The previous catalog stays live.
- **No-op when unchanged** — if the provider added nothing, nothing is
  committed and no deploy fires.
- **Credentials never enter the repo** — the playlist (which embeds
  credentialed stream URLs) is fetched, parsed, then deleted; it is also
  gitignored. The committed `zeo.db.gz` contains only numeric stream ids.

## One-time setup (5 minutes)

The workflow needs 4 repo secrets. Set them under
**GitHub repo → Settings → Secrets and variables → Actions → New repository secret**:

| Secret               | Required | Where to find the value                                             |
| -------------------- | -------- | -------------------------------------------------------------------- |
| `XTREAM_HOST`        | auto     | set by `scripts/set_github_secrets.py` (from Vercel `STREAMPLAY_PROVIDER_BASE_URL`) |
| `XTREAM_USER`        | auto     | set by the script — longest-expiry **Active** line, probed live       |
| `XTREAM_PASS`        | auto     | set by the script                                                     |
| `XTREAM_USER_2` / `XTREAM_PASS_2` | auto | fallback line, used automatically when the primary fails |
| `TMDB_API_KEY`       | done     | owner-supplied key — set (2026-10-27)                                 |
| `VERCEL_DEPLOY_HOOK` | optional | Vercel → Settings → Git → **Create Deploy Hook** → then `VERCEL_DEPLOY_HOOK=<url> python3.13 scripts/set_github_secrets.py` |

**All required secrets are already configured (2026-10-27)** — the pipeline
is live. To re-point lines after panel renewals, re-run:

```
VERCEL_TOKEN=<vercel-token> GITHUB_TOKEN=<github-token> \
  python3.13 scripts/set_github_secrets.py
```

It decrypts the current Vercel env, probes which lines are still Active,
prefers the longest expiry, and re-seals every secret.

### Verify it works

1. GitHub → **Actions** → **daily-catalog-sync** → **Run workflow** → Run.
2. Wait ~10–15 minutes (playlist is ~200 MB; build ~3 min).
3. Green run + a new commit `chore(sync): daily IPTV catalog sync <date>`
   on `main` → Vercel deploys → check the "New Releases" section on
   <https://stream.playbeatdigital.store/movies/> for fresh titles.

### If a run fails

The run log says exactly which stage failed:

- `playlist fetch failed` → provider down or the line expired: confirm the
  line still plays in an IPTV player, then re-run.
- `SANITY FAIL: …below the floor` → the provider returned a partial playlist;
  nothing was shipped. Just re-run later — the previous catalog stayed live.
- `Vercel deploy hook` warning → harmless if the push-based deploy ran.

## Notes

- Schedule: daily at **21:30 UTC (02:30 PKT / 03:00 IST)** — off-peak.
- Repo size: each real change commits ~16 MB. Over months this adds up; if
  the repo ever feels heavy, squash the `chore(sync)` history into a single
  commit (or ask for a Supabase-Storage-based variant that avoids commits).
- Live TV channels use a separate catalog (`data/channels.json`) and are NOT
  part of this sync — say the word if you want the live merge automated too.
