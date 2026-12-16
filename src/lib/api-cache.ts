// ---------------------------------------------------------------------------
// Shared client-side JSON cache.
//
// The Cloudflare SPA's useApi hook and the shared browse grid both read from
// this one module-level cache, so a prefetched route's chunk and data are
// already available when the page mounts. The cache is synchronous to read
// (peekApiCache/getCachedApi) and deduplicates in-flight requests.
// ---------------------------------------------------------------------------

/** Session cache lifetime for a page-level fetch. */
export const DEFAULT_API_CACHE_TTL_MS = 60_000;

const memory = new Map<string, { at: number; value: unknown }>();
const inflight = new Map<string, Promise<unknown>>();

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ApiCacheEntry<T> {
  at: number;
  value: T;
}

/**
 * Read any cached value for `path`, fresh or stale. Callers that show cached
 * data immediately and revalidate in the background use this; callers that
 * only want a fresh hit use getCachedApi.
 */
export function peekApiCache<T>(path: string): ApiCacheEntry<T> | undefined {
  const entry = memory.get(path);
  if (!entry) return undefined;
  return { at: entry.at, value: entry.value as T };
}

/** Return the cached value only while it is within `maxAgeMs`. */
export function getCachedApi<T>(
  path: string,
  maxAgeMs: number = DEFAULT_API_CACHE_TTL_MS
): T | undefined {
  const entry = memory.get(path);
  if (!entry) return undefined;
  return Date.now() - entry.at < maxAgeMs ? (entry.value as T) : undefined;
}

/**
 * Warm the cache for a route the viewer is about to open. Best-effort; the
 * real page load will surface errors.
 */
export function prefetchApi(
  path: string,
  maxAgeMs: number = DEFAULT_API_CACHE_TTL_MS
): void {
  void apiGet(path, undefined, maxAgeMs).catch(() => {
    // Prefetch is best-effort; navigation will surface real errors.
  });
}

/**
 * Fetch `path`, reusing the session cache for at most `maxAgeMs`.
 *
 * The default suits catalogue data. A route whose payload an operator edits
 * directly (the live server lists) passes a short window instead, so the edit
 * reaches an open tab without a reload. `maxAgeMs = 0` forces a network
 * refresh even when a cached value exists.
 */
export async function apiGet<T>(
  path: string,
  signal?: AbortSignal,
  maxAgeMs: number = DEFAULT_API_CACHE_TTL_MS
): Promise<T> {
  const cached = memory.get(path);
  if (cached && Date.now() - cached.at < maxAgeMs) return cached.value as T;

  const existing = inflight.get(path);
  if (existing) return existing as Promise<T>;

  const request = (async () => {
    const response = await fetch(path, {
      signal,
      headers: { Accept: "application/json" },
      credentials: "same-origin",
      // A title that failed before the AniList relay existed may still be
      // sitting in the browser cache as a 404. Revalidate media details so a
      // recovered response can replace it; the in-memory cache still absorbs
      // repeat views during the session.
      cache: path.startsWith("/api/media/") ? "no-cache" : "default",
    });
    if (!response.ok) {
      throw new ApiError(response.status, `Request failed: ${response.status}`);
    }
    const value = (await response.json()) as T;
    memory.set(path, { at: Date.now(), value });
    return value;
  })();

  inflight.set(path, request);
  try {
    return (await request) as T;
  } finally {
    inflight.delete(path);
  }
}

export function invalidateApiCache(pathPrefix: string): void {
  for (const key of memory.keys()) {
    if (key.startsWith(pathPrefix)) memory.delete(key);
  }
}
