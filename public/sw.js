/*
 * StreamPlay service worker — deliberately CACHE-FREE.
 *
 * Why no caching: this app streams live television and on-demand VOD through
 * /api/stream-proxy and /api/zeo/vod, and talks to Supabase for user data.
 * Caching any of that would risk serving stale manifests, leaked auth
 * fragments, or breaking HTTP Range requests. So this worker's only jobs are:
 *   1. satisfy PWA installability (network-offline passthrough for navigations)
 *   2. nothing else.
 * The browser's normal HTTP cache keeps doing its job; we never store
 * responses ourselves.
 */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request));
  }
  // Every other request goes straight to the network untouched.
});
