// Minimal ambient declarations for the Workers runtime globals this project uses.
// (A full `wrangler types` output can replace this file without any code change.)

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

interface ExportedHandler<Env = unknown> {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response>;
}

interface CacheStorage {
  default: Cache;
}

/**
 * HTMLRewriter, used by worker/index.ts to give a route its own preview tags
 * without shipping a second copy of index.html. Only the element handler is
 * declared; the runtime API is far larger.
 */
interface HTMLRewriterElement {
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  setInnerContent(content: string): void;
}

interface HTMLRewriterHandler {
  element?(element: HTMLRewriterElement): void;
}

declare class HTMLRewriter {
  on(selector: string, handlers: HTMLRewriterHandler): HTMLRewriter;
  transform(response: Response): Response;
}

/** Rate Limiting binding (top-level `ratelimits` in wrangler.jsonc). */
interface RateLimit {
  limit(options: { key: string; delta?: number }): Promise<{ success: boolean }>;
}

// Next.js augments RequestInit with its fetch cache options. The shared data
// modules pass `{ next: { revalidate } }` to fetch; the Workers runtime ignores
// unknown init properties, so declaring them here keeps those modules
// type-checking unchanged while the real caching happens in worker/lib/cache.ts.
interface RequestInit {
  next?: { revalidate?: number | false; tags?: string[] };
  // Next's fetch accepts `tags` directly in some call sites via a wider type.

  cf?: unknown;
}
