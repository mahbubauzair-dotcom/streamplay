You are working on my EXISTING StreamPlay website:
https://stream.playbeatdigital.store/

Implement the attached approved homepage design inside the existing application. Do the implementation, not just a plan. First read this whole package and inspect the connected repository. Confirm the actual repository, framework, branch, routes, data sources and PWA implementation from its files. Do not assume a repository based on my other projects. If no repository is connected, ask me to attach/connect the StreamPlay repository before making a patch.

SOURCE OF TRUTH
- StreamPlay-Final.html is the complete approved visual reference, including integrated header, six hero slides, six homepage sections and footer.
- source/template.html and source/build_html.py are editable preview sources. Images are in assets/. The final HTML embeds images for portability; extract/use local optimized assets in the production app.
- references/ contains original header, original HTML, screenshots and brand reference. Original header/footer are secondary references: the integrated final HTML takes priority where they differ.
- references/footer-legal-pack/ contains original footer and seven legal-page DRAFTS. They have placeholders; they are not verified business facts or approved final policies.

IMPLEMENTATION SCOPE
1. Apply the black/dark cinematic visual design with red accents, supplied StreamPlay branding, responsive spacing and typography. Remove Unsplash backgrounds from the affected homepage design. Use the supplied title artwork. Preserve working production catalogue artwork elsewhere.
2. Header: Home, Watch, Live TV, Cinema, My List, Devices; responsive mobile menu, functional search, notifications and install control. No Creator Hub. Map labels to actual existing routes and functionality; preserve old routes/deep links. No fake unread notification dot. If Devices or another destination does not exist, implement a truthful helpful destination using current product capabilities, without claiming unsupported device features.
3. Hero slides, in this order: IPL / T20 Cricket; Drishyam 3; Bridgerton Season 4; Hoppers; Kohrra Season 2; Project Hail Mary. Follow supplied composition/artwork, readable overlays, controls and mobile crops. Respect reduced motion and keyboard access. Metadata in the preview is editorial sample content; reconcile availability, titles and IDs with the production catalogue. Do not imply a match is currently live or a title playable without a verified matching source.
4. Sections, in order: Continue Watching, Trending Now, Live TV, Movies, Series, New Releases. Match row/card layouts, scroll controls and View All behavior. Connect these to EXISTING real catalogue/player/history/favorites data and APIs. Do not replace the production catalogue with the six demo titles. Continue Watching must reflect real playback progress and resume correctly; show an honest empty state when absent. Use real ranking/release data where available; otherwise use accurately labeled curated/recently added selections.
5. Footer: responsive six-column layout matching the reference, including Explore, Help, Company, Legal and Get the App. Link to real internal routes. Reuse existing approved legal pages when available. Adapt supplied drafts only to confirmed business details and actual site behavior. Never fabricate contact emails, company registration, policies, social accounts or content licenses. Keep unresolved drafts unpublished and list exactly which owner details are missing; finish the rest of the UI work.

EXISTING PWA — REUSE IT
A read-only live check on 2026-10-12 found:
- /manifest.webmanifest returned HTTP 200, name StreamPlay, start_url '/', scope '/', display 'standalone', theme/background '#0b0f17'.
- /brand/icon-192.png and /brand/icon-512.png returned 200 with correct actual dimensions.
- Served application code registers /sw.js and handles beforeinstallprompt/appinstalled.
- Header and footer show Install StreamPlay controls.
- /sw.js returned 200 and intentionally uses network-only navigation handling, without Cache Storage caching.
These are configuration/source observations, NOT proof of installation on every device or offline support. Recheck the repository/current live version before implementation.
Do NOT build a second PWA or duplicate the manifest, service worker registration, install event listeners or prompt. Preserve the current manifest identity, scope, icons and update behavior. Wire header/footer controls to ONE shared existing install state/handler. Preserve correct installed/dismissed behavior and truthful platform fallback instructions. Do not add caching of streams, authenticated responses, user data or video manifests. Do not claim offline playback. The standalone HTML is a design preview, not a replacement PWA implementation.

PRESERVE PRODUCTION FUNCTIONALITY
Keep existing authentication, Supabase/database integration, API routes, stream proxies, player, channel directory, movie/series detail routes, favorites, playback history, admin features, environment variables and current hosting intact. Inspect the actual stack before choosing components. Convert the preview into maintainable components/styles in that stack; do not replace the project with a standalone HTML file, iframe or separate framework. Avoid duplicate headers/footers. Preserve stream range requests and player behavior. No destructive database migrations, hard-coded credentials, unrelated dependency upgrades or broad rewrites.
Preview-only localStorage/demo handlers and unavailable-source dialogs are not production integrations. Reuse the real app state and supported playback paths. An unavailable title should show an honest unavailable state, never a fake working Play button.

VALIDATION AND DELIVERY
- Run the repository's relevant lint/typecheck/build and meaningful existing tests; report exact outcomes, including unavailable checks.
- Inspect desktop, tablet and mobile layouts, horizontal overflow, hero controls, keyboard focus, dialogs, menu, search, section links, legal links and footer.
- Verify existing login, catalogue navigation, favorites, resume playback and available live/VOD playback still work using authorized test data.
- Verify manifest/icon/service-worker delivery and shared PWA button logic. Report any real installation test separately from mocked events or source checks.
- Optimize production image delivery: local files, responsive sizes, sensible lazy loading; prioritize the visible hero. Avoid shipping large base64 image blocks in production JS when local assets work.
- Deliver changed-file list, concise behavior summary, validation evidence, unresolved inputs, and branch/commit/PR details if repository access allows. Do not claim a push, deployment, visual check or test succeeded without evidence.
- Prepare the implementation on a reviewable branch/PR. Do not deploy to the public live website until I explicitly request deployment.

Start by inspecting the repository and package, then implement the complete integration.
