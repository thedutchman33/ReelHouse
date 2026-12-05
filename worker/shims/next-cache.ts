// Minimal stand-in for `next/cache`'s `unstable_cache`, used only by
// src/lib/games.ts. Entries live for the lifetime of the Worker isolate, which
// is exactly the durability `unstable_cache` offers inside a single process —
// the real cross-request caching for this app happens in the Cache API layer
// (worker/lib/cache.ts).
export function unstable_cache<TArgs extends unknown[], TResult>(
  fn: (...args: TArgs) => Promise<TResult>,
  _keyParts?: string[],
  options?: { revalidate?: number | false; tags?: string[] }
): (...args: TArgs) => Promise<TResult> {
  const ttlMs = typeof options?.revalidate === "number" ? options.revalidate * 1000 : 0;
  let value: TResult | undefined;
  let expires = 0;

  return async (...args: TArgs) => {
    const now = Date.now();
    if (value !== undefined && (ttlMs === 0 || now < expires)) return value;
    const next = await fn(...args);
    value = next;
    expires = now + ttlMs;
    return next;
  };
}

export function revalidatePath(): void {}
export function revalidateTag(): void {}
