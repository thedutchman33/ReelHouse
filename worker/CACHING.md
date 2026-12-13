# API caching

Three caches act on an `/api/*` response, in this order:

```
browser  ->  Cloudflare edge (zone config)  ->  Worker
```

The Worker's own layer is `worker/lib/cache.ts`; the windows it uses are the
table in `worker/lib/cache-policy.ts`. Read those two files before changing a
TTL.

## 1. Worker (in the repository)

- A cache miss runs the route, stores the response in the Workers Cache API,
  and stamps it with `x-rh-cached-at`, `x-rh-ttl` and `x-rh-stale`.
- A hit younger than `ttl` is served with `Age` and `X-RH-Cache: HIT`.
- A hit between `ttl` and `ttl + stale` is served immediately and refreshed in
  `ctx.waitUntil` (`X-RH-Cache: HIT`, original `Age`).
- A hit past every window is still served when the loader throws or answers
  5xx (`X-RH-Cache: STALE`, `Warning: 110`). That is `stale-if-error`.
- The stored copy's `Cache-Control` is a **retention envelope**
  (`ttl + stale + 24 h`), because the Cache API expires entries by that header.
  The header sent to the client is different: `wireCacheControl()` caps browser
  freshness at 5 minutes and CDN freshness at 1 hour.
- The cache key is path + sorted, non-tracking query parameters on
  `https://reelhouse.cache.vN`. It contains no cookie, no `Authorization` and
  no host. Only `GET` responses explicitly marked `public` with status 200 are
  stored; `private`, `no-store`, 404s and 5xx are never stored, and
  `Set-Cookie` is stripped.
- Cache entries are per Cloudflare location. A deploy that changes a response
  shape must bump `CACHE_ORIGIN` (`vN`); that orphans every old entry without a
  purge.
- `/api/live-plan` uses `CACHE_POLICY.livePlan` — **five seconds fresh, no stale
  window** — instead of the five-minute `live` family. That payload is the
  Servers picker, so an edit to a server catalogue has to reach a visitor almost
  immediately: an entry older than five seconds is reloaded instead of served
  while a refresh runs behind it. `wireCacheControl` caps the browser and the
  CDN at the same five seconds, so no layer can stretch the window. The handlers
  are pure configuration lookups, so this costs one lookup per location per five
  seconds and no upstream call.

## 2. Cloudflare edge (dashboard — NOT in this repository)

Production currently answers `/api/*` with `CF-Cache-Status: HIT`, which means
a zone-level cache rule is active. It is the one layer this repository cannot
version, so record its settings here whenever they change:

| Setting | Required value | Why |
| --- | --- | --- |
| Cache Rule match | `http.host in {"reelhouse.me" "www.reelhouse.me"} and starts_with(http.request.uri.path, "/api/")` | Only the JSON API is edge-cached. |
| Eligible for cache | on, for `GET` | Everything user-specific is `private`/`no-store` and is skipped by Cloudflare. |
| Edge TTL | respect origin (`s-maxage`) | The Worker caps `s-maxage` at 1 h. |
| Browser Cache TTL | **Respect Existing Headers** | The current 4-hour rewrite (`max-age=14400`) overrides the 5-minute cap and lets data outlive the Worker's window in a tab. |
| Cache key | default (host + path + query) | Must not include cookies or headers. |

If the rule is ever removed, steady-state caching degrades to one Worker
invocation per response instead of zero; correctness does not change.

To force a clean slate without waiting for expiry: bump `CACHE_ORIGIN` in
`worker/lib/cache.ts` **and** purge `/api/*` in the Cloudflare dashboard. The
namespace bump alone only resets the Worker's layer.

## 3. Browser

`apiGet` (`web/src/lib/api.ts`) keeps responses in a module-level map for 60
seconds and deduplicates in-flight requests. HTTP freshness is capped by
`max-age` (5 minutes), so a reload after that revalidates.

The live plan opts out of that 60-second window: `/watch/f1` and
`/watch/cricket` call `useApi` with `LIVE_PLAN_MAX_AGE_MS` (5 s), so an open tab
picks up a catalogue edit on its next mount instead of keeping the old list.

## Concurrency and the Free plan

- Cloudflare collapses simultaneous CDN misses per cache key per location, and
  that is what prevents a burst of visitors from becoming a burst of upstream
  calls.
- The Worker does not keep a module-level promise map for in-flight loads:
  awaiting a promise created by another request performs I/O on that request's
  behalf, which the Workers runtime cancels. (The TMDB limiter in `src/lib/tmdb.ts`
  was rewritten for the same reason.) A stale entry is refreshed at most once
  per isolate per 30-second cooldown, using plain timestamps.
- `/api/home/rows/all` is a cache-only aggregate: it reads the twelve row
  entries and never calls TMDB. Rows it does not find are returned in `missing`
  and fetched individually by the client. Its response is only cacheable while
  it is complete, and only for the weakest row's remaining freshness.
- Free plan limits that matter here: 100,000 requests/day, 10 ms CPU per
  invocation, 50 external subrequests. A warm hit is under 1 ms; the aggregate
  is assembly only.

## Invariants

1. A response with `Cache-Control: private` or `no-store` is never stored, not
   even when the route passes an explicit fallback policy.
2. The cache key never contains credentials, cookies, or an `Authorization`
   header, so two visitors share one public entry.
3. `Set-Cookie` never reaches a stored entry.
4. A 404 or 5xx is never stored, so a recovered title or a transient upstream
   failure cannot stick for a TTL.
5. Personalized routes (`/api/calendar/tracked`, `/api/watchlist`, auth, …)
   answer `private`/`no-store` and are never in the shared cache.

`src/lib/__tests__/api-cache.test.ts` checks 1–4 plus the TTL/lifecycle
behaviour; keep it passing when changing this layer.
