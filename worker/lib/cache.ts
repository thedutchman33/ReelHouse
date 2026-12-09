// ---------------------------------------------------------------------------
// Edge caching for public API responses.
//
// The Workers Cache API has no built-in stale-while-revalidate, so this module
// adds it: each entry carries the time it was written, a hit younger than
// `ttl` is served as-is, and a hit between `ttl` and `ttl + stale` is served
// immediately while a background refresh runs in `ctx.waitUntil`.
//
// The entry also carries its own policy (`x-rh-ttl` / `x-rh-stale`). That is
// what lets a caller check the cache *before* running a route handler: a
// handler that has not run cannot tell us its Cache-Control, and asking it
// first meant every "HIT" still executed the whole route and then threw the
// result away. Now a hit costs one cache lookup and nothing else.
//
// Rules enforced here:
//   * Only GET is cacheable.
//   * Only responses explicitly declared public are stored. A route that sets
//     `no-store` (anything user-specific) can never leak into the shared cache.
//   * The cache key is built from the full canonical URL *plus* every query
//     parameter, sorted, so ?q=a&page=2 can never collide with ?page=2&q=a and
//     an unknown parameter can never silently reuse another response.
// ---------------------------------------------------------------------------

declare const caches: { default: Cache };

// v4: the doomsday row gained VisionQuest. Bumping the namespace means the
// six-hour row written by the previous deploy is never served after this one,
// instead of hiding the new card until the entry expires.
// v3: /api/home gained a `hero` field. A namespace bump means entries written
// by the previous deploy (which lack it) are never served after this one.
const CACHE_ORIGIN = "https://reelhouse.cache.v4";

/** Header we stamp on a stored response so we can age it ourselves. */
const STORED_AT = "x-rh-cached-at";
/** The policy the producer declared, stored so a hit needs no handler call. */
const STORED_TTL = "x-rh-ttl";
const STORED_STALE = "x-rh-stale";

export interface CachePolicy {
  /** Fresh window, in seconds. */
  ttl: number;
  /** Extra window served stale while a refresh runs, in seconds. */
  stale?: number;
}

/** Stable key for a request: path + sorted query, on a private origin. */
export function cacheKeyFor(request: Request): Request {
  const url = new URL(request.url);
  const params = [...url.searchParams.entries()].sort(([a], [b]) =>
    a === b ? 0 : a < b ? -1 : 1
  );
  const search = params.length
    ? `?${params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&")}`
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

/**
 * Serve `request` from the edge cache, running `load` only on a miss.
 *
 * `fallback` is the policy to use when an entry was written before the policy
 * headers existed, or when the loaded response's headers are unreadable.
 */
export async function cachedResponse(
  request: Request,
  ctx: ExecutionContext,
  load: () => Promise<Response>,
  fallback?: CachePolicy
): Promise<Response> {
  if (request.method !== "GET") return load();

  const cache = caches.default;
  const key = cacheKeyFor(request);
  const hit = await cache.match(key);

  if (hit) {
    const storedAt = Number(hit.headers.get(STORED_AT) ?? 0);
    const ageSeconds = storedAt ? (Date.now() - storedAt) / 1000 : Infinity;
    const ttl = Number(hit.headers.get(STORED_TTL) ?? fallback?.ttl ?? 0);
    const stale = Number(hit.headers.get(STORED_STALE) ?? fallback?.stale ?? 0);
    if (ttl > 0 && ageSeconds <= ttl) {
      return withAge(hit, ageSeconds);
    }
    if (ttl > 0 && ageSeconds <= ttl + stale) {
      // Stale but usable: answer now, refresh behind the response.
      ctx.waitUntil(
        refresh(cache, key, load, { ttl, stale }).catch(() => {
          /* A failed background refresh keeps the stale entry in place. */
        })
      );
      return withAge(hit, ageSeconds);
    }
  }

  const fresh = await load();
  if (isPubliclyCacheable(fresh)) {
    const policy = policyFromHeaders(fresh.headers) ?? fallback;
    if (policy) {
      ctx.waitUntil(
        cache.put(key, toStored(fresh.clone(), policy)).catch((error) => {
          // A write that fails (e.g. the invocation ran out of subrequests) must
          // not be silent: the endpoint would serve every request as a miss.
          console.error("cache put failed:", key.url, error);
        })
      );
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

async function refresh(
  cache: Cache,
  key: Request,
  load: () => Promise<Response>,
  fallback: CachePolicy
): Promise<void> {
  const response = await load();
  if (!isPubliclyCacheable(response)) return;
  const policy = policyFromHeaders(response.headers) ?? fallback;
  await cache.put(key, toStored(response, policy)).catch((error) => {
    console.error("cache refresh failed:", key.url, error);
  });
}

/**
 * Stamp the policy onto a response so a hit can be aged without the handler.
 *
 * The body is wrapped, never read: materializing it with arrayBuffer() copied
 * every cached payload into memory a second time, and on the Free plan that
 * copy is charged to the same 10 ms CPU budget as the work that produced it.
 */
function toStored(response: Response, policy: CachePolicy): Response {
  const headers = new Headers(response.headers);
  headers.set(STORED_AT, String(Date.now()));
  headers.set(STORED_TTL, String(policy.ttl));
  headers.set(STORED_STALE, String(policy.stale ?? 0));
  headers.set(
    "Cache-Control",
    `public, max-age=${Math.max(0, policy.ttl)}, s-maxage=${Math.max(0, policy.ttl)}`
  );
  // The Cache API refuses to store a response that carries Set-Cookie.
  headers.delete("Set-Cookie");
  return new Response(response.body, { status: response.status, headers });
}

function withAge(response: Response, ageSeconds: number): Response {
  const headers = new Headers(response.headers);
  headers.set("Age", String(Math.max(0, Math.floor(ageSeconds))));
  headers.set("X-RH-Cache", "HIT");
  // Internal bookkeeping stays in the cache, not on the wire.
  headers.delete(STORED_TTL);
  headers.delete(STORED_STALE);
  headers.delete(STORED_AT);
  return new Response(response.body, { status: response.status, headers });
}

/** Standard JSON response with a cache policy the helper above understands. */
export function json(
  body: unknown,
  init: { status?: number; ttl?: number; stale?: number; headers?: HeadersInit } = {}
): Response {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json; charset=utf-8");
  if (init.ttl !== undefined) {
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
