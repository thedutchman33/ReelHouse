// ---------------------------------------------------------------------------
// Cache policy: one table for every /api/* response, and the three caches that
// act on it.
//
//   1. Browser        `max-age` is capped at WIRE_MAX_AGE (5 min).
//   2. Cloudflare edge  the zone's Cache Rule for /api/* (see worker/CACHING.md)
//                       honours this header, capped at WIRE_S_MAXAGE (1 h).
//   3. Worker          its own freshness and stale windows live in x-rh-ttl /
//                       x-rh-stale on the stored entry, never in the response
//                       header that leaves the Worker.
//
// Keeping (3) out of the wire header is the point of this module. Before it,
// toStored() wrote the internal TTL into `s-maxage`, so a six-hour Worker
// window silently became a six-hour CDN window as well, and the two could not
// be tuned apart. The wire header is now computed here, from the same policy,
// and the entry's retention envelope (ttl + stale + stale-if-error) is written
// only onto the cached copy.
//
// The edge layer is configured in the Cloudflare dashboard and is the one piece
// the repository cannot ship. worker/CACHING.md records the settings; keep that
// document true when the dashboard changes.
// ---------------------------------------------------------------------------

export interface CachePolicy {
  /** Fresh window enforced by the Worker, in seconds. */
  ttl: number;
  /** Extra window served stale while a background refresh runs, in seconds. */
  stale?: number;
}

/**
 * Endpoint families. Values are the Worker's own windows; the wire caps below
 * decide how much of that a browser or the CDN may keep.
 *
 * | family     | endpoints                                              |
 * | ---------- | ------------------------------------------------------ |
 * | catalogue  | /api/home, home/rows, hero-art, media, trailers,       |
 * |            | /api/release-calendar, /api/ott, /api/ott/:id          |
 * | daily      | /api/games, /api/release-week                          |
 * | stats      | /api/cricket/stats/*                                   |
 * | playback   | /api/watch-plan                                        |
 * | live       | /api/live, /api/f1/schedule                            |
 * | live-plan  | /api/live-plan (five seconds, see below)               |
 *
 * Registry routes (src/app/api/**) declare their own window in
 * Cache-Control; cachedResponse reads it and applies the same wire caps. This
 * table is the contract for the endpoints the Worker owns.
 */
export const CACHE_POLICY = {
  catalogue: { ttl: 6 * 60 * 60, stale: 24 * 60 * 60 },
  daily: { ttl: 30 * 60, stale: 24 * 60 * 60 },
  stats: { ttl: 60 * 60, stale: 24 * 60 * 60 },
  playback: { ttl: 10 * 60, stale: 60 * 60 },
  live: { ttl: 5 * 60, stale: 60 * 60 },
  /**
   * The live server plans. Deliberately much shorter than the rest of `live`:
   * the plan IS the Servers picker, and it changes whenever the checked-in
   * catalogue does (a source is replaced, renamed or retired). An operator
   * should see that edit on the next page load instead of waiting out a
   * five-minute window, so this is five seconds with no stale window — an entry
   * older than that is reloaded synchronously rather than served while a
   * refresh runs behind it. `wireCacheControl` then caps the browser and the CDN
   * at the same five seconds, so all three layers agree.
   *
   * The cost is one configuration lookup per location per five seconds: a plan
   * reads the catalogue and runs no upstream call, which is what makes a window
   * this short affordable.
   */
  livePlan: { ttl: 5, stale: 0 },
} as const satisfies Record<string, CachePolicy>;

/**
 * Longest a browser may keep an API response without asking again. Five
 * minutes is short enough that catalogue data cannot outlive the Worker's
 * window in a tab that stayed open all evening.
 */
export const WIRE_MAX_AGE = 300;

/**
 * Longest the CDN may keep an API response. Revalidation after this window is
 * a Cache API read in the Worker (well under 1 ms), not an upstream call, so
 * the cost of a shorter CDN window is one invocation rather than one TMDB hit.
 */
export const WIRE_S_MAXAGE = 3600;

/**
 * How long a stored entry survives past `ttl + stale` so an upstream failure
 * can still be answered with the last good body instead of a 5xx.
 */
export const STALE_IF_ERROR = 24 * 60 * 60;

/**
 * The header a cache-managed response carries on the wire. A miss and a hit
 * deliberately produce the same string; only `Age` and `X-RH-Cache` differ.
 */
export function wireCacheControl(policy: CachePolicy): string {
  const ttl = Math.max(0, Math.floor(policy.ttl));
  if (ttl === 0) return "no-store";
  const maxAge = Math.min(ttl, WIRE_MAX_AGE);
  const sMaxAge = Math.min(ttl, WIRE_S_MAXAGE);
  const swr = Math.min(Math.max(0, Math.floor(policy.stale ?? 0)), WIRE_S_MAXAGE);
  return [
    "public",
    `max-age=${maxAge}`,
    `s-maxage=${sMaxAge}`,
    `stale-while-revalidate=${swr}`,
    `stale-if-error=${STALE_IF_ERROR}`,
  ].join(", ");
}

/**
 * How long the Cache API should keep the stored copy.
 *
 * The Cache API expires entries according to their Cache-Control, so this has
 * to cover every window the Worker may still want to serve: without it the
 * entry would disappear exactly when stale-while-revalidate and
 * stale-if-error needed it.
 */
export function retentionSeconds(policy: CachePolicy): number {
  const ttl = Math.max(0, Math.floor(policy.ttl));
  const stale = Math.max(0, Math.floor(policy.stale ?? 0));
  return ttl + stale + STALE_IF_ERROR;
}
