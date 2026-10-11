# StreamPlay — Watch · Explore · Enjoy

![StreamPlay](public/brand/og.jpg)

A cinematic streaming interface for **10,071 free live television channels** from
179 countries, built on top of two open catalogs:

- [`iptv-org/iptv`](https://github.com/iptv-org/iptv) — the global channel index (metadata, streams, logos)
- [`Free-TV/IPTV`](https://github.com/Free-TV/IPTV) — the curated "quality-over-quantity" playlist (used as a **verification signal**)

Neither repository ships a web app — they are data collections. StreamPlay is the
missing front end: a dark, broadcast-grade, single-page experience with a
resilient playback engine.

## Features

| Area | Details |
| --- | --- |
| **Home** | Auto-rotating hero of 10 hand-picked featured channels, **Browse-by-country section** (179 countries & regions, live search, one tap into a filtered grid), rails for Trending, Free-TV Verified, 7 genres, daily shuffle, continue-watching, mission-control stats band |
| **Browse** | Live search, country selector (179), 29 category chips, sort (top-ranked / A-Z / shuffle), verified-only toggle, load-more pagination, deep-linkable URL state |
| **Watch** | Custom HLS player (hls.js) with **multi-source auto-failover**, adaptive quality menu, source switcher, PiP, fullscreen, keyboard shortcuts (`space`, `m`, `f`, `↑`/`↓`) |
| **Resilience** | Per-channel attempt chain: https direct → secure relay → next source. Relay routes around CORS, mixed-content and UA/referrer requirements |
| **Personal** | Favorites + recently watched in `localStorage`, **M3U playlist export** (works in VLC / IPTV Smarters) |
| **Search** | ⌘K command palette with debounced server search, recent searches, quick actions |
| **Logos** | Two-stage loading: CDN direct → cached server relay (handles imgur/wikimedia rate-limiting) → deterministic gradient initials tile |

## Architecture

```
data/
  channels.json     curated catalog: 10,071 channels, 14.3k sources, score-ranked
  meta.json         countries/categories with counts, featured ids, logo host allowlist
src/
  app/page.tsx      single-route SPA (hash-routed views: home / browse / watch / favorites)
  app/api/catalog/  meta + channels (+ids batch) endpoints over in-memory JSON
  app/api/stream-proxy    HLS relay: manifest rewriting, segment piping, per-source headers
  app/api/logo-proxy      cached image relay for throttled logo CDNs
  components/tv/    navbar, hero-carousel, channel-card/rail, video-player, search-palette…
  components/views/ home / browse / watch / favorites view containers
  lib/catalog.ts    server data layer (module-cached, filter/sort/paginate)
scripts/
  build_catalog.py  joins channels+streams+logos+freetv playlist into the dataset
  verify_proxy.py   end-to-end playback pipeline verification
```

### Data pipeline

`scripts/build_catalog.py` downloads the iptv-org API dumps and the Free-TV
playlist, then:

1. keeps only channels with ≥1 linked stream, drops NSFW and closed channels
2. ranks and dedupes sources per channel (https first, quality, no geo/not-24-7)
3. attaches the best logo, country/flag, categories
4. marks channels present in the Free-TV curated playlist as **verified** (gold badge)
5. computes a relevance score used for rails and default ordering

Re-run with `python3 scripts/build_catalog.py` (needs the raw dumps in
`repo-analysis/` — URLs are inside the script's sibling `analyze_data.py`).

### Why a stream proxy?

Most free IPTV streams fail in a browser for one of three reasons: `http://`
sources are blocked on an https page, many origins lack CORS headers, and some
require a specific `User-Agent`/`Referer`. `/api/stream-proxy` rewrites every
manifest so all child playlists, segments and AES keys flow back through the
relay, while target hosts are restricted to the dataset allowlist.

## Optional: Supabase — community stream-health votes

Viewers can report whether a stream currently **works** or is **broken**
(👍/👎 on the watch page), with a live "% working · N reports" meter. The
feature activates automatically once wired — before that, it simply never
renders (graceful degradation).

1. Create a free project at [supabase.com](https://supabase.com)
2. Run `supabase/schema.sql` once in **Dashboard → SQL Editor** (idempotent)
3. Set server-side env vars (never exposed to the browser):

   ```
   SUPABASE_URL=https://<project-ref>.supabase.co
   SUPABASE_ANON_KEY=<anon public key>
   ```

Only the public `anon` key is used — Row-Level Security (see `supabase/schema.sql`)
constrains it to insert/select on the `stream_votes` table. The app talks to
Supabase exclusively through `/api/health` (GET summary, POST vote), which also
applies lightweight per-device rate limiting.

## Deploy to Vercel

StreamPlay is a zero-config Vercel deploy — the catalog ships with the repo and
the HLS relay runs on serverless functions out of the box (`data/*.json` is
bundled into the functions via `outputFileTracingIncludes`).

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fworlddollarquest-dev%2Fstreamplay&project-name=streamplay&env=SUPABASE_URL%2CSUPABASE_ANON_KEY)

**Environment variables** (Dashboard → Project → Settings → Environment Variables):

| Variable | Required | Value |
| --- | --- | --- |
| `SUPABASE_URL` | optional | `https://<project-ref>.supabase.co` — enables stream-health voting |
| `SUPABASE_ANON_KEY` | optional | Supabase **anon public** key (server-side only, never shipped to the browser) |
| `NEXT_PUBLIC_SITE_URL` | optional | Your production URL — makes OpenGraph images absolute. Falls back to Vercel's auto `VERCEL_URL` if unset |

The app deploys and plays fine with **no** env vars at all — the Supabase pair
merely switches on the community voting widget. After adding them, redeploy
once (Deployments → ⋯ → Redeploy) and voting is live.

Prefer the CLI? `npm i -g vercel && vercel --prod` from the repo root does the
same thing.

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · shadcn/ui · hls.js ·
zustand · sonner · lucide-react

## Legal

StreamPlay stores no video content. It indexes publicly available stream URLs
submitted to the source repositories (CC0-licensed data). Stream availability
varies by region and time — the failover engine exists precisely because of
this. Channel data belongs to the respective broadcasters.
