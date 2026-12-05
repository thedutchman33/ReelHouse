// ---------------------------------------------------------------------------
// Edge caching for public API responses.
//
// The Workers Cache API has no built-in stale-while-revalidate, so this module
// adds it: each entry carries the time it was written, a hit younger than
// `ttl` is served as-is, and a hit between `ttl` and `ttl + stale` is served
// immediately while a background refresh runs in `ctx.waitUntil`.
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

const CACHE_ORIGIN = "https://reelhouse.cache.v2";

/** Header we stamp on a stored response so we can age it ourselves. */
const STORED_AT = "x-rh-cached-at";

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
 * Serve `request` from the edge cache when possible, otherwise (re)build it
 * with `load`. `load` returns the response to cache; anything marked no-store
 * is passed straight through and never stored.
 */
export async function cachedJson(
  request: Request,
  ctx: ExecutionContext,
  policy: CachePolicy,
  load: () => Promise<Response>
): Promise<Response> {
  if (request.method !== "GET") return load();

  const cache = caches.default;
  const key = cacheKeyFor(request);
  const hit = await cache.match(key);

  if (hit) {
    const storedAt = Number(hit.headers.get(STORED_AT) ?? 0);
    const ageSeconds = storedAt ? (Date.now() - storedAt) / 1000 : Infinity;
    if (ageSeconds <= policy.ttl) {
      return withAge(hit, ageSeconds);
    }
    if (ageSeconds <= policy.ttl + (policy.stale ?? 0)) {
      // Stale but usable: answer now, refresh behind the response.
      ctx.waitUntil(
        refresh(cache, key, load).catch(() => {
          /* A failed background refresh keeps the stale entry in place. */
        })
      );
      return withAge(hit, ageSeconds);
    }
  }

  const fresh = await load();
  if (isPubliclyCacheable(fresh)) {
    ctx.waitUntil(cache.put(key, await toStored(fresh.clone(), policy)));
  }
  return fresh;
}

async function refresh(
  cache: Cache,
  key: Request,
  load: () => Promise<Response>
): Promise<void> {
  const response = await load();
  if (!isPubliclyCacheable(response)) return;
  await cache.put(key, await toStored(response, { ttl: 0 }));
}

/** Buffer a response once so it can be both returned and stored. */
async function toStored(response: Response, policy: CachePolicy): Promise<Response> {
  const body = await response.arrayBuffer();
  const headers = new Headers(response.headers);
  headers.set(STORED_AT, String(Date.now()));
  headers.set(
    "Cache-Control",
    `public, max-age=${Math.max(0, policy.ttl)}, s-maxage=${Math.max(0, policy.ttl)}`
  );
  // The Cache API refuses to store a response that carries Set-Cookie.
  headers.delete("Set-Cookie");
  return new Response(body, { status: response.status, headers });
}

function withAge(response: Response, ageSeconds: number): Response {
  const headers = new Headers(response.headers);
  headers.set("Age", String(Math.max(0, Math.floor(ageSeconds))));
  headers.set("X-RH-Cache", "HIT");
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
