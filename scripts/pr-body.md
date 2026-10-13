# Homepage redesign 2026 — approved cinematic design, verified catalogue integration

Implements the approved homepage design package (`StreamPlay-GLM53-Package.zip`) inside the existing Next.js app. **No production deploy is included in this PR** — merging `main` will trigger the Vercel auto-deploy; that step awaits explicit owner approval.

## What changed (25 files, +1780/−518)

### Header (`src/components/tv/navbar.tsx`)
- Approved labels wired to **real existing routes**: Home `#/`, Watch `#/browse`, Live TV (rAF smooth-scroll to the home Live TV rail, cross-route), Cinema `#/movies`, My List `#/favorites` (live count), Devices (honest capabilities dialog).
- Responsive mobile menu (hamburger panel + install CTA); search reuses the existing ⌘K palette; notifications show a truthful "all caught up" state (no fake unread dot); **Install App reuses the single shared `beforeinstallprompt` handler** from the existing PWA implementation (`src/lib/pwa-install.ts`) — no second manifest, service worker, or install listener was created.
- All legacy deep links preserved (`#/watch→livetv` mapping, `#/movie→movies`, `#/show→series`).

### Hero (`src/components/home/hero.tsx` + `src/lib/hero-slides.ts`)
- 6 slides in the approved fixed order: IPL/T20 Cricket, Drishyam 3, Bridgerton Season 4, Hoppers, Kohrra Season 2, Project Hail Mary.
- Crossfade carousel with thumbs, prev/pause/next controls, 7s autoplay that pauses on hover/focus/hidden tab/open dialogs, `prefers-reduced-motion` default-paused, keyboard arrows, touch swipe, `inert`+`aria` slide management, design-exact responsive geometry (stacked layout ≤760px).
- Every spotlight title was **verified against the production catalogue before wiring CTAs** (see below). CTAs claim only what was playback-verified — no fake Play buttons, no live-match claims.

### Sections (`src/components/home/row.tsx` + `src/components/views/view-home.tsx`)
- Fixed order: Continue Watching, Trending Now, Live TV, Movies, Series, New Releases.
- **Continue Watching reads real `vodProgress`** (resume at exact position, "min left" progress bars) with an honest empty state when there is no history.
- Trending / Movies / Series / New Releases render the real production directory rails (channels + Zeo movies/series) with honest counts and NEW badges — demo titles were not substituted for the catalogue.
- Live TV section anchors real sports channels (`#sp-livetv`) plus a directory card into `#/browse`.

### Footer (`src/components/tv/footer.tsx`)
- Responsive six-column design (Brand, Explore, Help & Support, Company, Legal, Get the App) linking only to real internal routes / real behavior.
- The 7 supplied legal drafts are shown **clearly labelled "Unpublished draft — pending owner details"** inside dialogs; nothing was fabricated (no contact emails, company registration, policies, social accounts, or content licences).
- Get the App uses the same shared install handler + honest iOS/Chrome fallback hints; fake store badges were not added.
- Artwork credits included in a `<details>` block.

### Assets
- Supplied hero artwork extracted from the embedded base64 blocks and optimized into `public/hero/` (6 heroes at 1920/1100w + 6 4:5 thumbs, ~1.4 MB total; slide 1 eager + `fetchpriority=high`, the rest lazy). `scripts/optimize_hero_assets.py` regenerates them. No large base64 chunks ship in production JS.

### Chore
- `store.ts` `vodContinueList()` return shape fixed to match its declared type (pre-existing tsc error; now consumed by the home view). Old `hero-carousel.tsx` removed (replaced).

## Catalogue verification (before any CTA was wired)

| Title | Verified match | CTA shown |
|---|---|---|
| Drishyam 3 | movies 1062438 (mp4/H.264) | Watch now — **playback-tested** (readyState 4) |
| Hoppers | movies 1058382 (EN mp4) | Watch now — **playback-tested** (readyState 4) |
| Project Hail Mary | movies 1058750 (EN mkv/H.264) | Watch now — **playback-tested** (readyState 4) |
| Bridgerton Season 4 | series 2337, S4 present (8 eps) | Explore series (no play claim) |
| Kohrra Season 2 | series 6343, S2 present (6 eps) | Explore series (no play claim) |
| IPL/T20 Cricket | 404 sports channels in directory | Explore sports (no live-match claim) |

## PWA — reused, not rebuilt

`/manifest.webmanifest`, `/sw.js` (deliberately cache-free navigation passthrough), `/brand/icon-192.png` + `icon-512.png`, and the single shared `beforeinstallprompt` handler are untouched. Header/footer install CTAs share the existing install state (available / installed / iOS / unavailable → honest fallback toast). No streams, auth responses, or user data are cached; no offline-playback claims.

## Verification evidence

- `tsc --noEmit`: **0 errors in `src/`** (remaining errors are outside the app, in `examples/` / `skills/` scaffolding, pre-existing).
- `eslint`: 0 errors (5 pre-existing warnings in untouched files).
- `bun run build`: success (includes `ensure-zeodb.mjs` guard + standalone copy steps).
- Production-server smoke: home, manifest, sw.js, hero assets, Zeo + catalog APIs all 200.
- Browser QA (1440 / 820 / 390 + 380 px): hero slides/thumbs/controls/keyboard/swipe; Drishyam/Hoppers/PHM CTAs navigate and **actually play** (resume positions persisted; Continue Watching card appeared with "min left" and resumed at 621s); Live TV nav scroll verified desktop+mobile; Devices/Notifications/DMCA-draft dialogs verified; search palette finds Kohrra; favourites heart → My List badge → favourites page; no horizontal overflow anywhere; SW registered + activated; install fallback toast honest. Screenshots under `download/qa/`.
- Live-channel end-to-end playback could **not** be verified from the sandbox: upstream CDNs are unreachable from this environment (direct = 000, proxy = 403; production proxy returns the identical 403). Player/proxy code is untouched by this PR.

## Missing owner inputs (blocking legal publication, flagged not fixed)

The supplied legal drafts remain unpublished pending: legal entity name & address, contact emails, effective dates, governing law — and a decision on publishing them.

## Deployment

⚠️ Merging this PR into `main` triggers the Vercel production auto-deploy. Per instruction, **deployment awaits explicit owner approval**.
