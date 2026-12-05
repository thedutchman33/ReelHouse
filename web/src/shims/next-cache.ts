// `next/cache` in the browser build.
//
// src/lib/games.ts wraps its directory fetch in `unstable_cache`. In the SPA the
// real caching happens in web/src/lib/api.ts (memory + dedupe) and at the edge
// (worker/lib/cache.ts), so the wrapper only has to exist and pass through.
export function unstable_cache<TArgs extends unknown[], TResult>(
  fn: (...args: TArgs) => Promise<TResult>,
  _keyParts?: string[],
  _options?: { revalidate?: number | false; tags?: string[] }
): (...args: TArgs) => Promise<TResult> {
  return fn;
}

export function revalidatePath(): void {}
export function revalidateTag(): void {}
