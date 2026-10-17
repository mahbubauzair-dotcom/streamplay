# Route-Mapping Report — SEO-Friendly Public Routes Migration

Branch: `feat/seo-friendly-routes` · Status: **preview, awaiting owner approval**
This report maps every existing hash route to its new public equivalent, its
canonical URL, and its indexing policy.

## 1. Architecture findings (inspection before implementation)

- StreamPlay is a **Next.js 16 App Router hash-SPA**: a single route (`/`,
  `src/app/page.tsx`) whose views are switched by a client-side hash router
  (`src/lib/store.ts → parseHash`). Hash fragments never reach the server, so
  all legacy bookmarks keep working unchanged — the SPA shell is untouched.
- Two catalog data planes power the app, and the new public routes **reuse
  them directly (no second catalog)**:
  - **Live TV**: `data/channels.json` (10,071 channels) via `src/lib/catalog.ts`
    + `/api/catalog/*` + `/api/stream-proxy` (relay, UA/Referer handling).
  - **VOD**: `data/zeo/zeo.db` (SQLite: movies/series/episodes) via
    `src/lib/zeo.ts` + `/api/zeo/*`.
- **Live TV inspection result**: there is NO dedicated live-TV hash route. The
  navbar "Live TV" button scrolled to the homepage's `#sp-livetv` section; the
  channel catalog/discovery UI lives at `#/browse` (search + country/language/
  quality/category filters) and playback at `#/watch/:id` (player/session).
- **Browse inspection result**: `#/browse` is a **public discovery page**
  (channel grid + filters) — NOT a player/session destination. Playback URLs
  exist only inside the JS app at runtime; the relay never publishes provider
  sources in any public HTML.
- **Favorites inspection result**: `#/favorites` is personalized,
  localStorage-only (no accounts, no server state). It is inherently private
  and stays out of the sitemap and off the public-route set.

## 2. Route map

| Existing hash route | What it does | New public equivalent | Canonical URL | Indexing |
|---|---|---|---|---|
 | `#/` (home) | Hero + rails (live + VOD) | SPA homepage (unchanged) | `https://stream.playbeatdigital.store/` | **indexable** (single H1, self-canonical) |
 | `#/movies` | VOD movies catalog (search/genre/language/sort) | `/movies/` server-rendered landing + links into app | `https://stream.playbeatdigital.store/movies/` | **indexable** |
 | `#/movie/:id` | Movie detail view (in-app) | `/movies/:slug/` detail page per eligible movie | `https://stream.playbeatdigital.store/movies/<slug>/` | **indexable** (eligible records only) |
 | `#/series` | VOD series catalog | `/webseries/` landing | `https://stream.playbeatdigital.store/webseries/` | **indexable** |
 | `#/show/:id?play=` | Series detail + episode player (in-app) | `/webseries/:slug/` detail page per eligible series | `https://stream.playbeatdigital.store/webseries/<slug>/` | **indexable** (eligible records only) |
 | `#/browse` | Live-channel discovery (filters, search) | `/browse/` A–Z directory of every eligible verified channel + `/live-tv/` category directory | `https://stream.playbeatdigital.store/browse/`, `/live-tv/` | **indexable** (both) |
 | `#/watch/:id` | Live player (session destination) | `/live-tv/:slug/` channel **profile** page; playback deep-link `/#/watch/:id` preserved | `https://stream.playbeatdigital.store/live-tv/<slug>/` | **profile indexable**; the `#/watch/` session URL is NOT in the sitemap |
 | `#/favorites` | Personalized list (localStorage) | **none — intentionally private** | — | **never indexed, never in sitemap** |
 | `#/admin`, `#/admin/streams` | Operator panel (Supabase admin role) | none | — | **never indexed** (+ client-side noindex best-effort) |
 | `#/admin/seo` | SEO audit panel (Supabase admin role) | none | — | **never indexed** (+ client-side noindex best-effort) |
| `/live-tv/category/<key>/` | — (new) | Category directory pages (≥12 eligible channels) | `https://stream.playbeatdigital.store/live-tv/category/<key>/` | **indexable** |

Notes:
- Slug forms: `/movies/<name>-<id>/`, `/webseries/<name>-<id>/`,
  `/live-tv/<channel-id-slug>/` — slugs derive from verified catalog fields.
- Old hash bookmarks keep working (the SPA is unchanged). The app navbar and
  footer now also emit real crawlable anchors to the public routes.
- Both `/movies` and `/movies/` serve the page; every page emits a
  self-referencing canonical to the trailing-slash form and the sitemap lists
  only slash URLs, so signals consolidate there. (Next.js strips trailing
  slashes from redirect destinations when `trailingSlash: false`, so a 308
  from the bare form is not expressible without loops — documented in
  `next.config.ts`.)

## 3. Metadata generation policy (honesty rules)

- Detail metadata is generated **only from verified catalog fields** (name,
  year, category, audio language, quality, episode counts, country, logo).
  No synopsis field exists in the source catalog → descriptions are
  fact-derived and every such record is flagged "needs editorial review"
  (visible via the admin metadata manifest).
- **Nothing is invented**: no ratings, no release dates, no availability or
  broadcast claims. JSON-LD is limited to `WebSite`, `BreadcrumbList`,
  `Movie`, `TVSeries` with only real fields.
- **Uniqueness enforced** (tested): 9 same-brand/different-country channel
  collisions are disambiguated with the verified ISO country code
  (e.g. "Arte (DE) / Arte (FR)"); irreducible collisions are excluded from
  the public set. Duplicate-title/description audit = 0 issues.
- **No leakage** (tested): no `m3u8`, no stream-proxy/VOD relay URLs, no
  tokens, no provider source URLs in any registry metadata, page HTML or
  sitemap entry. Artwork is served through the app's existing same-origin
  `/api/logo-proxy` (host-allowlisted) — no third-party artwork hosts and no
  mixed content.

## 4. Sitemap / indexing policy

- `sitemap.xml` is generated from the SEO registry (single source of truth):
  5 landings + 13 category pages + eligible movies/series/channels
  (7,948 URLs currently). Excluded by construction: favorites, admin, API,
  `#/watch/` sessions, search/filter states, non-eligible records.
- No `lastmod` is emitted (no trustworthy per-record timestamps exist).
- `robots.txt` is a dynamic app route (`src/app/robots.ts`, revalidate 1h):
  the public catalogue stays crawlable while `/api/`, `/auth/`, `/admin`,
  `/watch/`, `/movie/`, `/show/` and `/favorites` (player deep links and
  private screens) are disallowed; the static `public/robots.txt` file was
  removed when this route shipped.

## 5. Regression evidence

- Unit tests: **57/57 pass** (`bun test`) — includes 20 pre-existing SEO
  suite tests plus 37 new: legacy hash-route parsing (all 10 route shapes),
  SPA shell wiring (all views), favorites store, admin Bearer gate, registry
  honesty/uniqueness/eligibility, sitemap policy, JSON-LD safety, canonical
  + H1 source pins.
- Route checks: **58/58 pass** (`scripts/verify_routes.sh` against a local
  production build) — status codes, canonicals, single H1, 404s for invalid
  slugs and `/favorites` path, sitemap contents, robots + GSC verification
  file byte-intact, admin APIs still 401-gated, catalog APIs healthy.
- Browser pass (real UI): `#/browse` discovery UI, `#/watch/<id>` player UI +
  data + relay manifest (200, rewritten HLS), favorites seed/toggle,
  `#/movies`/`#/series` grids, `#/admin/*` gates, navbar public-link
  navigation with working back/forward.
- Environment caveat: video decode stalls at readyState 0 in this sandbox
  (same sandbox currently 502s logo fetches / 429s imgur) — the playback code
  path is verified through the manifest layer; decode-level verification
  should be repeated on the preview/production URL.
