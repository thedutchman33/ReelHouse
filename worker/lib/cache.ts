// ---------------------------------------------------------------------------
// Edge caching for public API responses.
//
// The Workers Cache API has no built-in stale-while-revalidate, so this module
// adds it: each entry carries the time it was written, a hit younger than
// `ttl` is served as-is, and a hit between `ttl` and `ttl + stale` is served
// immediately while a background refresh runs in `ctx.waitUntil`. An entry
// past both windows is still served when the upstream load throws or answers
// 5xx (`stale-if-error`), rather than turning a transient failure into a page
// that cannot load.
//
// The entry carries its own policy (`x-rh-ttl` / `x-rh-stale`). That is what
// lets a caller check the cache *before* running a route handler: a handler
// that has not run cannot tell us its Cache-Control, and asking it first meant
// every "HIT" still executed the whole route and then threw the result away.
// Now a hit costs one cache lookup and nothing else.
//
// The header that leaves the Worker is NOT the entry's policy. See
// cache-policy.ts: the wire TTL is capped for browsers and the CDN, while the
// stored copy keeps a longer retention envelope so the stale windows can
// actually be served. The Cache API expires entries by Cache-Control, so a
// stored copy written with `max-age = ttl` would vanish exactly when SWR
// needed it.
//
// Rules enforced here:
//   * Only GET is cacheable.
//   * Only responses explicitly declared public are stored. A route that sets
//     `no-store` or `private` (anything user-specific) can never leak into the
//     shared cache, and a 404 is never stored (an upstream failure is also a
//     404 here).
//   * The key is the path plus every *non-tracking* query parameter, sorted by
//     name and value, on a private origin. It contains no cookie, no
//     Authorization header and no host, so two visitors share one entry for a
//     public payload, and ?q=a&page=2 cannot collide with ?page=2&q=a.
//   * `Set-Cookie` is stripped before storing; the Cache API would reject it
//     anyway, and a shared entry must never carry one.
//
// Concurrency: two simultaneous misses in one location can still both call the
// upstream. Cloudflare collapses identical CDN misses per cache key per
// location, and that is the layer that covers them. This module deliberately
// does NOT keep a module-level promise map for in-flight loads: awaiting a
// promise created by another request performs I/O on that request's behalf,
// which the Workers runtime cancels (the TMDB limiter in this repository was
// rewritten for exactly that reason). Stale refreshes are still bounded by a
// per-isolate cooldown below, using plain timestamps rather than promises.
// ---------------------------------------------------------------------------
import {
  retentionSeconds,
  wireCacheControl,
  type CachePolicy,
} from "./cache-policy";

export type { CachePolicy };

declare const caches: { default: Cache };

// v5: the entry format gained a retention envelope, wire TTLs are capped, and
// cache keys drop tracking parameters. Bumping the namespace means no entry
// written by the previous deploy (with its six-hour CDN TTL baked into
// Cache-Control) is served after this one.
// v6: the cricket server catalogue changed (a new source page), so the stored
// /api/live-plan payload would have kept listing the retired server for its
// whole five-minute fresh window plus the one-hour stale window.
// v7: /api/live-plan moved to its own five-second policy. A stored entry carries
// the policy it was written with, so an entry written under the old five-minute
// window would have kept ignoring the new one.
const CACHE_ORIGIN = "https://reelhouse.cache.v7";

/** Header we stamp on a stored response so we can age it ourselves. */
const STORED_AT = "x-rh-cached-at";
/** The policy the producer declared, stored so a hit needs no handler call. */
const STORED_TTL = "x-rh-ttl";
const STORED_STALE = "x-rh-stale";

/**
 * Query parameters that never change which payload a route returns. Dropping
 * them keeps a shared link from creating a second copy of the same response;
 * no route handler reads any of them.
 */
const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "yclid",
  "mc_cid",
  "mc_eid",
]);

function isTrackingParam(name: string): boolean {
  return name.startsWith("utm_") || TRACKING_PARAMS.has(name);
}

/** Stable key for a request: path + sorted, non-tracking query, on a private origin. */
export function cacheKeyFor(request: Request): Request {
  const url = new URL(request.url);
  const params = [...url.searchParams.entries()]
    .filter(([name]) => !isTrackingParam(name))
    .sort(([aKey, aValue], [bKey, bValue]) => {
      if (aKey !== bKey) return aKey < bKey ? -1 : 1;
      if (aValue === bValue) return 0;
      return aValue < bValue ? -1 : 1;
    });
  const search = params.length
    ? `?${params
        .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
        .join("&")}`
    : "";
  return new Request(`${CACHE_ORIGIN}${url.pathname}${search}`, { method: "GET" });
}

/** True when a response is explicitly marked shareable by its producer. */
function isPubliclyCacheable(response: Response): boolean {
  const cc = response.headers.get("Cache-Control") ?? "";
  if (/\bno-store\b|\bprivate\b/i.test(cc)) return false;
  // Never persist a 404: an upstream AniList/transient failure is also a 404
  // here, and caching it would hide a recovered title for the full TTL.
  return response.status === 200;
}

/**
 * Read the caching policy a route declared in its own `Cache-Control`.
 * Anything private or without a positive max-age is not edge-cacheable.
 */
export function policyFromHeaders(headers: Headers): CachePolicy | null {
  const cc = headers.get("Cache-Control") ?? "";
  if (!cc || /\bno-store\b|\bprivate\b/i.test(cc)) return null;
  const smax = /s-maxage=(\d+)/i.exec(cc);
  const max = /max-age=(\d+)/i.exec(cc);
  const swr = /stale-while-revalidate=(\d+)/i.exec(cc);
  const ttl = Number(smax?.[1] ?? max?.[1] ?? 0);
  if (!ttl) return null;
  return { ttl, stale: Number(swr?.[1] ?? 0) };
}

export interface CachedEntry {
  /** A copy owned by this request; safe to read or return. */
  response: Response;
  /** Whole seconds since the entry was written. */
  age: number;
  /** The producer's freshness window, in seconds. */
  ttl: number;
  /** The producer's stale-while-revalidate window, in seconds. */
  stale: number;
}

/**
 * Read one entry without running a loader.
 *
 * Returns entries past their freshness window too: callers decide whether they
 * may be served stale. Used by cache-only aggregations (the home row batch).
 */
export async function readCached(request: Request): Promise<CachedEntry | null> {
  const hit = await caches.default.match(cacheKeyFor(request));
  if (!hit) return null;
  const storedAt = Number(hit.headers.get(STORED_AT) ?? 0);
  const ttl = Number(hit.headers.get(STORED_TTL) ?? 0);
  if (!storedAt || !ttl) return null;
  return {
    response: hit,
    age: Math.max(0, (Date.now() - storedAt) / 1000),
    ttl,
    stale: Number(hit.headers.get(STORED_STALE) ?? 0),
  };
}

/**
 * A ready-to-send copy of a *fresh* entry, or null.
 *
 * worker/index.ts calls this before the rate limiter: a cache hit costs no
 * upstream work and must not consume the visitor's abuse allowance. Stale
 * entries are deliberately not returned here — they are handled by
 * cachedResponse, which also schedules the refresh.
 */
export async function peekCached(request: Request): Promise<Response | null> {
  if (request.method !== "GET") return null;
  const entry = await readCached(request);
  if (!entry || entry.age > entry.ttl) return null;
  return withAge(entry);
}

/**
 * Serve `request` from the edge cache, running `load` only on a miss.
 *
 * `fallback` is used only when the loaded response carries no usable policy of
 * its own; a response that declares `no-store` or `private` is never stored,
 * whatever the fallback says.
 */
export async function cachedResponse(
  request: Request,
  ctx: ExecutionContext,
  load: () => Promise<Response>,
  fallback?: CachePolicy
): Promise<Response> {
  if (request.method !== "GET") return load();

  const key = cacheKeyFor(request);
  const entry = await readCached(request);

  if (entry && entry.age <= entry.ttl) {
    return withAge(entry);
  }

  if (entry && entry.age <= entry.ttl + entry.stale) {
    // Stale but usable: answer now, refresh behind the response. One refresh
    // per key per isolate per cooldown, so a burst of visitors does not become
    // a burst of upstream calls.
    if (refreshedRecently(key.url)) {
      ctx.waitUntil(
        refresh(key, load, { ttl: entry.ttl, stale: entry.stale }).catch(() => {
          /* A failed background refresh keeps the stale entry in place. */
        })
      );
    }
    return withAge(entry);
  }

  let fresh: Response;
  try {
    fresh = await load();
  } catch (error) {
    // The upstream is down and we still hold a body: an out-of-date catalogue
    // is better than an error page.
    if (entry) return withAge(entry, true);
    throw error;
  }

  if (entry && fresh.status >= 500) return withAge(entry, true);

  if (isPubliclyCacheable(fresh)) {
    const policy = policyFromHeaders(fresh.headers) ?? fallback;
    if (policy) {
      ctx.waitUntil(
        cachePut(key, toStored(fresh.clone(), policy)).catch((error) => {
          // A write that fails (e.g. the invocation ran out of subrequests) must
          // not be silent: the endpoint would serve every request as a miss.
          console.error("cache put failed:", key.url, error);
        })
      );
      return withWirePolicy(fresh, policy);
    }
  }
  return fresh;
}

/**
 * Cache with an explicit policy. Catalog endpoints pass the same values they
 * put in their response headers, so a hit can be aged without reading them.
 */
export async function cachedJson(
  request: Request,
  ctx: ExecutionContext,
  policy: CachePolicy,
  load: () => Promise<Response>
): Promise<Response> {
  return cachedResponse(request, ctx, load, policy);
}

/** The last time this isolate started a background refresh, per cache key. */
const refreshes = new Map<string, number>();

/** Minimum gap between background refreshes of the same key in one isolate. */
const REFRESH_COOLDOWN_MS = 30_000;

/** How many keys the cooldown map may hold before stale entries are pruned. */
const REFRESH_COOLDOWN_KEYS = 256;

/**
 * True when this request should start a refresh.
 *
 * This is a plain timestamp check, not a shared promise: the check and the
 * write happen in one synchronous block, so concurrent requests in this
 * isolate see the marker and skip. It is best-effort by design — another
 * isolate (or location) still refreshes once, and Cloudflare's request
 * collapsing covers the rest.
 */
function refreshedRecently(keyUrl: string): boolean {
  const now = Date.now();
  const last = refreshes.get(keyUrl) ?? 0;
  if (now - last < REFRESH_COOLDOWN_MS) return false;
  refreshes.set(keyUrl, now);
  if (refreshes.size > REFRESH_COOLDOWN_KEYS) {
    for (const [url, at] of refreshes) {
      if (now - at >= REFRESH_COOLDOWN_MS) refreshes.delete(url);
    }
  }
  return true;
}

async function refresh(
  key: Request,
  load: () => Promise<Response>,
  fallback: CachePolicy
): Promise<void> {
  const response = await load();
  if (!isPubliclyCacheable(response)) return;
  const policy = policyFromHeaders(response.headers) ?? fallback;
  if (!policy) return;
  await cachePut(key, toStored(response, policy));
}

async function cachePut(key: Request, response: Response): Promise<void> {
  try {
    await caches.default.put(key, response);
  } catch (error) {
    // A stored entry is an optimisation; a failed write must not fail a request
    // that already has a good response to return.
    console.error("cache put failed:", key.url, error);
  }
}

/**
 * The copy that lives in the cache.
 *
 * Its Cache-Control is a retention envelope, not a wire TTL: the Cache API
 * expires entries by this header, so it has to cover the fresh, stale and
 * stale-if-error windows. withAge() replaces it with wireCacheControl() before
 * the response leaves the Worker.
 *
 * The body is wrapped, never read: materializing it with arrayBuffer() copied
 * every cached payload into memory a second time, and on the Free plan that
 * copy is charged to the same 10 ms CPU budget as the work that produced it.
 */
function toStored(response: Response, policy: CachePolicy): Response {
  const headers = new Headers(response.headers);
  const retention = retentionSeconds(policy);
  headers.set(STORED_AT, String(Date.now()));
  headers.set(STORED_TTL, String(policy.ttl));
  headers.set(STORED_STALE, String(policy.stale ?? 0));
  headers.set("Cache-Control", `public, max-age=${retention}, s-maxage=${retention}`);
  // The Cache API refuses to store a response that carries Set-Cookie, and a
  // shared entry must never carry one.
  headers.delete("Set-Cookie");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** Turn a stored entry into the response the client sees. */
function withAge(entry: CachedEntry, stale = false): Response {
  const headers = new Headers(entry.response.headers);
  headers.set("Age", String(Math.max(0, Math.floor(entry.age))));
  headers.set("Cache-Control", wireCacheControl({ ttl: entry.ttl, stale: entry.stale }));
  headers.set("X-RH-Cache", stale ? "STALE" : "HIT");
  if (stale) headers.set("Warning", '110 - "Response is Stale"');
  // Internal bookkeeping stays in the cache, not on the wire.
  headers.delete(STORED_TTL);
  headers.delete(STORED_STALE);
  headers.delete(STORED_AT);
  return new Response(entry.response.body, {
    status: entry.response.status,
    statusText: entry.response.statusText,
    headers,
  });
}

/**
 * Apply the wire caps to a response that is about to be returned on a miss.
 *
 * Without this the producer's full internal window (six hours for the
 * catalogue) would reach the CDN, which is how the Worker TTL used to become
 * the CDN TTL. A hit and a miss now carry exactly the same Cache-Control.
 */
function withWirePolicy(response: Response, policy: CachePolicy): Response {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", wireCacheControl(policy));
  headers.set("X-RH-Cache", "MISS");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** Standard JSON response with a cache policy the helper above understands. */
export function json(
  body: unknown,
  init: { status?: number; ttl?: number; stale?: number; headers?: HeadersInit } = {}
): Response {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json; charset=utf-8");
  if (init.ttl !== undefined) {
    // The producer's internal window. cachedResponse applies the wire caps
    // before this leaves the Worker; a hit is aged from x-rh-ttl.
    headers.set(
      "Cache-Control",
      `public, max-age=${init.ttl}, s-maxage=${init.ttl}, stale-while-revalidate=${init.stale ?? 0}`
    );
  } else if ((init.status ?? 200) >= 400) {
    // A transient upstream failure must not stick in the browser. Only 200s
    // are stored at the edge; this closes the same hole in browser caches.
    headers.set("Cache-Control", "no-store");
  }
  headers.set("X-RH-Cache", "MISS");
  return new Response(JSON.stringify(body), { status: init.status ?? 200, headers });
}

/** User-specific response: never stored at the edge, never cached by browsers. */
export function privateJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, private",
      Vary: "Cookie, Authorization",
    },
  });
}
