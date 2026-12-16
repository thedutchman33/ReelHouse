// ---------------------------------------------------------------------------
// API client hook for the Cloudflare SPA.
//
// The session cache and request dedupe live in @/lib/api-cache so the shared
// browse grid reads and writes the same entries. This module adds the React
// hook on top:
//
//   • Cache-first: an entry is read synchronously during render, so revisiting
//     a route paints real data immediately instead of flashing a skeleton.
//   • Stale-while-revalidate: an old entry stays on screen while a fresh copy
//     loads in the background.
//   • Every request is abortable, so navigating away cancels the work.
// ---------------------------------------------------------------------------
import { useEffect, useRef, useState } from "react";
import {
  ApiError,
  DEFAULT_API_CACHE_TTL_MS,
  apiGet,
  getCachedApi,
  invalidateApiCache,
  peekApiCache,
  prefetchApi,
} from "@/lib/api-cache";

export {
  ApiError,
  apiGet,
  getCachedApi,
  invalidateApiCache,
  peekApiCache,
  prefetchApi,
};

/** A stuck API request must not leave a page on its skeleton forever. */
const REQUEST_TIMEOUT_MS = 20_000;

export interface QueryState<T> {
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  /** True only on the very first load; later refreshes keep the old data. */
  initial: boolean;
}

/**
 * Read `path` (or skip when null) from the synchronous session cache and
 * revalidate when the entry is missing or older than `maxAgeMs`.
 * `refreshToken` forces a refetch without changing the URL.
 */
export function useApi<T>(
  path: string | null,
  refreshToken = 0,
  maxAgeMs: number = DEFAULT_API_CACHE_TTL_MS
): QueryState<T> {
  const [, setVersion] = useState(0);
  const [errorState, setErrorState] = useState<{
    key: string;
    error: ApiError | null;
  }>({ key: path ?? "", error: null });
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    if (!path) {
      setErrorState({ key: "", error: null });
      return;
    }

    const cached = peekApiCache<T>(path);
    const isFresh =
      cached !== undefined &&
      refreshToken === 0 &&
      Date.now() - cached.at < maxAgeMs;
    if (isFresh) {
      setErrorState((prev) =>
        prev.key === path && prev.error ? { key: path, error: null } : prev
      );
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
      if (!mounted.current) return;
      controller.abort();
      // A stale cached value can stay on screen; only report a timeout when
      // there is nothing to show.
      if (!peekApiCache<T>(path)) {
        setErrorState({
          key: path,
          error: new ApiError(0, "Request timed out"),
        });
      }
    }, REQUEST_TIMEOUT_MS);

    apiGet<T>(path, controller.signal, refreshToken > 0 ? 0 : maxAgeMs)
      .then(() => {
        window.clearTimeout(timeoutId);
        if (!mounted.current || controller.signal.aborted) return;
        setErrorState((prev) =>
          prev.key === path && prev.error ? { key: path, error: null } : prev
        );
        setVersion((version) => version + 1);
      })
      .catch((error: unknown) => {
        window.clearTimeout(timeoutId);
        if (!mounted.current || controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        // Stale-while-revalidate: keep a stale cached value when a refresh
        // fails, rather than replacing a working page with an error state.
        if (peekApiCache<T>(path)) return;
        setErrorState({
          key: path,
          error:
            error instanceof ApiError
              ? error
              : new ApiError(0, "Network request failed"),
        });
      });

    return () => {
      mounted.current = false;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [path, refreshToken, maxAgeMs]);

  const entry = path ? peekApiCache<T>(path) : undefined;
  const error = path && errorState.key === path ? errorState.error : null;
  const loading = Boolean(path) && !entry && !error;

  return {
    data: entry ? entry.value : null,
    error,
    loading,
    initial: loading,
  };
}

export function invalidate(pathPrefix: string): void {
  invalidateApiCache(pathPrefix);
}
