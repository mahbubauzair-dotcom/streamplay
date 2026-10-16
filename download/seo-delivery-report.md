# StreamPlay SEO — End-to-End Delivery Report
Branch: `feat/seo-end-to-end` @ `c6f90d6` (pushed to GitHub, PR-ready) · Base: `44e4c1b` (current production)
**NOT deployed — awaiting your explicit instruction.**

## 1. Changed files (33)

**New (12):**
- `src/lib/seo/effective-metadata.ts` — override merge + validation (shared by public pages + editor)
- `src/lib/seo/shell-metadata.ts` — route-aware SPA-shell metadata (canonical strategy)
- `src/app/home-shell.tsx` — client home wrapper (page.tsx is now a server component → `/` supports overrides)
- `src/components/seo/shared.tsx`, `src/components/seo/metadata-panel.tsx`, `src/components/seo/gsc-panel.tsx` — admin UI
- `src/app/api/admin/seo/metadata/route.ts` (+ `/bulk`) — inventory / save / reset / bulk detect+apply
- `src/app/api/admin/seo/gsc/properties|report|inspect|sitemaps/route.ts` — real GSC endpoints
- `src/app/api/admin/seo/google-verify/route.ts` — serves `google<TOKEN>.html` (strict shape; public GET, admin POST/DELETE)
- `supabase/schema-seo-metadata.sql` — ADDITIVE migration for your approval (not executed)
- `tests/seo-editor-metadata.test.ts` — 45 new tests

**Modified (21):** registry.ts (approved copy + patterns), layout.tsx, page.tsx, [...sp]/page.tsx, browse/movies/webseries/live-tv pages + 4 detail pages, terms/privacy pages, view-seo.tsx (tabbed, comparable-only deltas), crawler.ts (crawlBatch + shared page checks), gsc.ts (sites/report/inspect/sitemaps/resolveProperty), store.ts (overrides+settings+updateScan), next.config.ts (verification rewrite), scan route (scoped batches), gsc route (property select + full-scope reconnect), tests/routes-seo.test.ts (2 pins updated to new architecture).

## 2. Route-by-route metadata (server-rendered, verified live)

| Route | SEO title | Focus keyword | Canonical | Indexable |
|---|---|---|---|---|
| `/` | StreamPlay \| Discover Movies, Series & Live TV | movies, series and live TV | self | yes |
| `/browse/` (Watch) | Browse Movies, Series & Live TV \| StreamPlay | browse movies, series and live TV | self | yes (page now shows featured movies + series + A–Z channels) |
| `/live-tv/` | Explore Live TV Channels, News & Sports \| StreamPlay | live TV channels | self | yes |
| `/movies/` | Discover Movies Across Genres & Languages \| StreamPlay | discover movies | self | yes |
| `/webseries/` | Discover Web Series & TV Shows \| StreamPlay | discover web series | self | yes |
| `/movies/{slug}/` | {title} ({year}) \| StreamPlay — year omitted when unknown | title (+year) | self | yes |
| `/webseries/{slug}/` | {title} ({year}) – Series & Episodes \| StreamPlay — "Episodes" only with episode data | title | self | yes |
| `/live-tv/{slug}/` | {name}{cc} – Live TV \| StreamPlay | name + live tv | self | yes |
| `/live-tv/category/{slug}/` | {Category} Live TV Channels \| StreamPlay | category + live tv channels | self | yes |
| `/terms-of-service/` | Terms of Service \| StreamPlay | — | self | yes |
| `/privacy-policy/` | Privacy Policy \| StreamPlay | — | self | yes |
| `/show/{id}` | real series title | — | → `/webseries/{slug}/` | canonical hand-off |
| `/movie/{id}` | real movie title | — | → `/movies/{slug}/` | canonical hand-off |
| `/watch/{id}` | real channel title | — | → `/live-tv/{slug}/` | canonical hand-off |
| `/favorites` | My List \| StreamPlay | — | — | noindex, nofollow |
| `/admin/seo` | SEO Management \| StreamPlay | — | — | noindex, nofollow |
| `/admin/streams` | Stream Administration \| StreamPlay | — | — | noindex, nofollow |
| `/admin/iptv` | Connections Administration \| StreamPlay | — | — | noindex, nofollow |

Every page: unique description (no generic repeats), OG/Twitter via Next metadata, real artwork or branded OG fallback, JSON-LD (Breadcrumb + Movie/TvSeries where supported — no invented ratings/dates). Episode-level pattern: no episode routes exist — episodes render on the series page (reported, not fabricated).

**Missing pages (reported, NOT created — spec rule):** About, Contact, Help Center, Plans & Pricing, Cookie Policy, Content Policy, standalone Copyright/DMCA page, Copyright report route (form exists as working modal + `/api/dmca` intake), Refund Policy, Compliance, Devices page (dialog only). Where substantive approved content exists it lives in stable routes: ToS §8 covers Copyright/DMCA, Privacy §7 covers cookies, Privacy §19 + ToS §12 cover contact; ToS "Payment-related questions" covers the free/no-payments stance.

## 3. Supabase migration (needs your approval — NOT executed)
`supabase/schema-seo-metadata.sql` — additive only: creates `seo_metadata_overrides` (per-URL manual metadata, keywords, canonical, robots, social) and `seo_settings` (GSC property selection, verification token). RLS enabled, same trust model as schema-seo.sql (anon key server-side only; every API route re-checks ADMIN_TOKEN). **Run it in Supabase → SQL Editor** to unlock saving. Until then everything works read-only with honest "storage unavailable" notices.

## 4. Google Cloud / Search Console setup (exact steps)
1. console.cloud.google.com → create/select project → **Enable "Search Console API"**.
2. Either:
   - **OAuth (recommended):** Create OAuth client (Web application). Authorized redirect URI: `https://stream.playbeatdigital.store/api/admin/seo/gsc/callback`. Set env `GOOGLE_OAUTH_CLIENT_ID` + `GOOGLE_OAUTH_CLIENT_SECRET` (already exist on Vercel — verify values are from THIS project).
   - **Service account:** create key, base64 the JSON → env `GSC_SERVICE_ACCOUNT_B64`; add the service-account email as **Owner** in GSC → Settings → Users.
3. GSC property must cover `https://stream.playbeatdigital.store`. A static verification file already exists (`/google0219847aa23e5a49.html`). New tokens: SEO panel → Search Console tab → "Serve token file" (or DNS TXT for Domain properties).
4. Env vars (names only, all already on Vercel): `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GSC_SERVICE_ACCOUNT_B64` (optional), `PAGESPEED_API_KEY` (optional), `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `ADMIN_TOKEN`, `NEXT_PUBLIC_SITE_URL`.
5. Never mix Branify credentials — StreamPlay uses its own project/property only.

## 5. Owner instructions (after deploy + SQL)
1. Open `/admin/seo`, enter ADMIN_TOKEN.
2. **Metadata tab**: search/filter/paginate the 8,824-page inventory → Edit (counts, duplicate warnings, labelled search/social previews) → Save (public page updates immediately) / Reset to generated. "Find metadata issues" → bulk previews → apply selected (manual overrides are never touched).
3. **Search Console tab**: Connect → pick the verified property (radio) → Run report (dates, compare, grouping, filters, paging, CSV export) → URL inspection (paste up to N URLs; resumable queue) → Sitemaps (list/submit) → Serve token file.
4. **Audit tab**: Run Quick Audit (discovery crawl) or pick a page type → Run Scoped Audit (resumable batches over the registry inventory; Stop keeps progress). "improved from" appears only between completed same-scope scans.

## 6. Validation results
- Tests **161/161** (45 new; 2 legacy pins updated to the new architecture), eslint clean, production build green (14 pages).
- Live smoke on the production build: approved copy in served HTML; `S.W.A.T (2017) – Series & Episodes | StreamPlay`; `/show/1669` canonical → `/webseries/s-w-a-t-1669/`; `/favorites` + `/admin/seo` noindex; inventory 8,824 pages; bulk 8,452 fact-based proposals; template-token + off-origin canonical rejected; save → honest 503 with remediation until SQL is run; admin gate 401 on all endpoints; verification rewrite (existing token 200, unknown 404); scoped batch audit 10/10 pages in 1.3 s; sitemap 8,826 URLs.
- Remaining external blockers: Google Cloud/Search Console API enablement (owner), schema-seo-metadata.sql execution (owner approval), GSC read permission for the credential on the property.

## 7. Honesty guarantees implemented
No dummy data anywhere (fake "improved from N" removed unless two completed same-scope scans exist); no invented ratings/dates/availability; API totals labeled; zero vs unavailable vs partial vs failed states distinguished; no silent OAuth scope broadening; no fake verification tokens; no "Request indexing" pretense; admin credentials never forwarded; SSRF-guarded crawling (same-origin only).
