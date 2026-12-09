/* ---------------------------------------------------------------------------
   Reelhouse app-shell service worker.

   Scope: the SPA deployment only (registered from web/src/main.tsx in a
   production build). It caches the shell document and content-hashed assets so
   an installed Reelhouse starts offline and repeat visits are cheap.

   Deliberately NOT cached:
     * /api/*      — several routes are per-account. A shared browser cache is
                     not scoped to a Supabase user, so serving one account's
                     watchlist to another (or to a signed-out viewer) would be
                     a privacy leak. Network only.
     * /auth/*     — same reason.
     * cross-origin — artwork and third-party players keep the browser's own
                     HTTP cache; this worker never proxies them.

   Navigation is network-first, so a deploy is visible on the next load; the
   cached document is only the offline fallback.
--------------------------------------------------------------------------- */

const VERSION = "rh-v1";
const SHELL = `${VERSION}-shell`;
const ASSETS = `${VERSION}-assets`;
const MAX_ASSETS = 90;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.add("/"))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !key.startsWith(VERSION))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

/** Keep the asset cache bounded: drop the oldest entries once it grows. */
async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_ASSETS) return;
  await Promise.all(keys.slice(0, keys.length - MAX_ASSETS).map((key) => cache.delete(key)));
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(ASSETS);
    await cache.put(request, response.clone());
    await trim(cache);
  }
  return response;
}

async function networkFirstNavigation(request) {
  try {
    const response = await fetch(request);
    return response;
  } catch (error) {
    const cached = await caches.match("/");
    if (cached) return cached;
    return new Response(
      "<!doctype html><meta name=viewport content='width=device-width'><title>Offline</title>" +
        "<body style='background:#111212;color:#f2f3f2;font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0'>" +
        "<p style='padding:24px;text-align:center'>Reelhouse needs a connection for this page.</p></body>",
      { headers: { "Content-Type": "text/html; charset=utf-8" }, status: 503 }
    );
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/sw.js") return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (url.pathname.startsWith("/assets/")) {
    // Content-hashed build output is immutable.
    event.respondWith(cacheFirst(request));
    return;
  }

  // Same-origin static files (icons, manifest, brand art). Cache-first with a
  // network update so a new favicon or brand asset is still picked up.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(ASSETS);
            await cache.put(request, response.clone());
            await trim(cache);
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
