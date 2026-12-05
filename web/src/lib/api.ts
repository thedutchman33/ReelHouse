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

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const cached = memory.get(path);
  if (cached && Date.now() - cached.at < MEMORY_TTL_MS) return cached.value as T;

  const existing = inflight.get(path);
  if (existing) return existing as Promise<T>;

  const request = (async () => {
    const response = await fetch(path, {
      signal,
      headers: { Accept: "application/json" },
      credentials: "same-origin",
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
  refreshToken = 0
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
    setState((prev) => ({
      ...prev,
      loading: true,
      initial: prev.data === null,
      error: null,
    }));
    apiGet<T>(path, controller.signal)
      .then((data) => {
        if (!mounted.current || controller.signal.aborted) return;
        setState({ data, error: null, loading: false, initial: false });
      })
      .catch((error: unknown) => {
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
      controller.abort();
    };
  }, [path, refreshToken]);

  return state;
}

export function invalidate(pathPrefix: string): void {
  for (const key of memory.keys()) {
    if (key.startsWith(pathPrefix)) memory.delete(key);
  }
}
