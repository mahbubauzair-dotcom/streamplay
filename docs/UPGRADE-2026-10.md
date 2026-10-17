# StreamPlay Upgrade — October 2026 (additive phases)

Every change in this upgrade is **additive**. Existing behavior (catalog,
player, proxies, legal pages, PWA) is unchanged; each new feature degrades
silently when its dependencies are missing.

## What shipped

| Phase | Feature | Files |
|---|---|---|
| A | Player touch gestures: double-tap ±10s with ripple (honest "LIVE" feedback when no DVR window), swipe up/down/left dismisses the player | `src/components/tv/video-player.tsx`, `view-watch.tsx`, `globals.css` |
| A | PiP button now visible on mobile (was desktop-only) | `video-player.tsx` |
| B | Multi-facet browse filters: **Language** (60 languages, real iptv-org data) + **Quality** (4K/1080p/720p/SD) alongside country/genre/sort/verified | `catalog.ts`, `types.ts`, `store.ts`, `api.ts`, `router.ts`, `view-browse.tsx` |
| B | Language enrichment pipeline | `scripts/enrich_languages.py`, `data/channels.json` (+`langs`), `data/meta.json` (+`languages`) |
| C | Mobile bottom navigation: Home · Live TV · Movies · Search · Library, safe-area insets, desktop untouched | `bottom-nav.tsx`, `page.tsx` |
| D | CDN edge caching: `s-maxage` + `stale-while-revalidate` on catalog/VOD APIs (health/votes stay `no-store`) | `api/catalog/channels`, `api/zeo/*` |
| D | Client stale-while-revalidate cache (localStorage, 5-min TTL) for first-page queries + rails; offline-tolerant | `lib/api.ts`, `use-catalog.ts` |
| E | Health cron worker: probes a rotating slice of the top-ranked directory per invocation | `api/cron/health/route.ts`, `lib/probe.ts`, `vercel.json` |
| E | Catalog respects unlist flags; healthy-first merge with fresh probe data | `lib/stream-flags.ts`, `lib/catalog.ts` |
| E | DMCA intake form (footer → dialog → `/api/dmca` → Supabase `dmca_reports`), honeypot + rate limit + mailto fallback | `info-dialogs.tsx`, `footer.tsx`, `api/dmca/route.ts` |
| E | Admin panel `#/admin/streams`: token-gated search + 1-click unlist/restore | `view-admin.tsx`, `api/admin/streams/route.ts` |

## Not implemented (deliberately)

- **Video.js / Shaka swap** — hls.js 1.7.3 is proven in production here; an
  engine swap risks playback regressions (the "don't destroy" rule).
- **Mini-EPG** — there is no reliable, free global EPG source for 10k
  channels; faking one would violate the site's honesty principle. A bounded
  XMLTV pipeline (iptv-org/epg for select countries) is possible later.
- **Prisma/Postgres catalog migration** — the in-memory JSON layer is fast
  and battle-tested; migrating adds risk with no user-visible gain.

## Setup (one-time, optional for each feature)

### 1. Supabase tables (health flags + DMCA storage)

Run `supabase/schema-phase2.sql` in Supabase dashboard → SQL Editor.
Without it: cron still probes and reports but cannot persist; the DMCA form
shows its email fallback; admin unlist returns 503. Nothing breaks.

### 2. Vercel env vars (all optional, feature-gating)

| Var | Effect when set | Effect when unset |
|---|---|---|
| `SUPABASE_URL` + `SUPABASE_ANON_KEY` + `admin_roles` row | `#/admin/streams` + admin API active | login page shows setup hint |
| `CRON_SECRET` | `/api/cron/health` requires `Authorization: Bearer <secret>`; Vercel Cron sends it automatically | endpoint stays open (probe-only, rate-bounded) |

### 3. Cron schedule

`vercel.json` registers `/api/cron/health` once per day (05:00 UTC) — the
maximum the Vercel **Hobby** plan allows (a 2-hour schedule is rejected at
deploy time on Hobby). The probed slice advances one step per day, so the
full sweep of the top ~960 completes every 8 days; each run probes ~120
channels in well under the 60 s Hobby function cap. Viewer votes
(`/api/health`) and the admin panel's per-channel "probe now" cover
everything else in real time. On Vercel Pro, flip the schedule to
`0 */2 * * *` for a full sweep in 16 hours.

### 4. Refresh language data (optional, when catalog rebuilds)

```bash
python3 scripts/enrich_languages.py   # fetches iptv-org API, updates data/
```

## Honest behavior notes

- One failed probe never hides a channel; **2 consecutive failures** unlist,
  any success re-lists, admins can always restore.
- Double-tap seek only engages when the stream actually has a DVR window;
  pure live-edge streams show a "LIVE" ripple instead of a broken jump.
- Probe coverage per sweep is the top ~960 ranked channels — the directory's
  long tail is still served without probe status, as today.
