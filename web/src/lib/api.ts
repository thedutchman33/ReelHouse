// ---------------------------------------------------------------------------
// API client.
//
// Every page fetches JSON from the same-origin Worker endpoints that replaced
// the Next.js route handlers. Three rules keep the client cheap:
//
//   1. Responses are cached in a module-level Map for the session, so moving
//      between /movies and /movie/603 and back does not refetch.
//   2. Concurrent requests for the same URL share one in-flight promise
//      (deduplication), which is what stops a rail and its detail page from
//      issuing the same TMDB call twice.
//   3. Every request is abortable, so navigating away cancels the work.
// ---------------------------------------------------------------------------
import { useEffect, useRef, useState } from "react";

const memory = new Map<string, { at: number; value: unknown }>();
const inflight = new Map<string, Promise<unknown>>();

/** Session cache lifetime for a page-level fetch. */
const MEMORY_TTL_MS = 60_000;

/** A stuck API request must not leave a page on its skeleton forever. */
const REQUEST_TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Warm the session cache for a route the pointer is about to open. The
 * detail page calls the same path through useApi, so a prefetched title is
 * already resolved by the time the click happens.
 */
export function prefetchApi(path: string): void {
  void apiGet(path).catch(() => {
    // Prefetch is best-effort; the real navigation will surface errors.
  });
}

/**
 * Fetch `path`, reusing the session cache for at most `maxAgeMs`.
 *
 * The default suits catalogue data. A route whose payload an operator edits
 * directly (the live server lists) passes a short window instead, so the edit
 * reaches an open tab without a reload.
 */
export async function apiGet<T>(
  path: string,
  signal?: AbortSignal,
  maxAgeMs: number = MEMORY_TTL_MS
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

export interface QueryState<T> {
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  /** True only on the very first load; later refreshes keep the old data. */
  initial: boolean;
}

/**
 * Fetch `path` (or skip when null) and expose loading/error state.
 * `refreshToken` forces a refetch without changing the URL.
 */
export function useApi<T>(
  path: string | null,
  refreshToken = 0,
  maxAgeMs: number = MEMORY_TTL_MS
): QueryState<T> {
  const [state, setState] = useState<QueryState<T>>({
    data: null,
    error: null,
    loading: Boolean(path),
    initial: Boolean(path),
  });
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    if (!path) {
      setState({ data: null, error: null, loading: false, initial: false });
      return;
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      if (!mounted.current) return;
      controller.abort();
      setState((prev) => ({
        data: prev.data,
        error: new ApiError(0, "Request timed out"),
        loading: false,
        initial: false,
      }));
    }, REQUEST_TIMEOUT_MS);
    setState((prev) => ({
      ...prev,
      loading: true,
      initial: prev.data === null,
      error: null,
    }));
    apiGet<T>(path, controller.signal, maxAgeMs)
      .then((data) => {
        window.clearTimeout(timeout);
        if (!mounted.current || controller.signal.aborted) return;
        setState({ data, error: null, loading: false, initial: false });
      })
      .catch((error: unknown) => {
        window.clearTimeout(timeout);
        if (!mounted.current || controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState((prev) => ({
          data: prev.data,
          error:
            error instanceof ApiError
              ? error
              : new ApiError(0, "Network request failed"),
          loading: false,
          initial: false,
        }));
      });
    return () => {
      mounted.current = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [path, refreshToken, maxAgeMs]);

  return state;
}

export function invalidate(pathPrefix: string): void {
  for (const key of memory.keys()) {
    if (key.startsWith(pathPrefix)) memory.delete(key);
  }
}
