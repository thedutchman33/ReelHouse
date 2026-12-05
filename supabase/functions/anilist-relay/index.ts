// ReelHouse → Supabase Edge Function → official AniList GraphQL API.
//
// AniList blocks most Cloudflare Workers at the IP level, so the Worker sends
// AniList requests here instead. This function is deliberately NOT a general
// proxy:
//   • requires the server-side shared secret;
//   • only accepts POST GraphQL queries (no mutations/subscriptions);
//   • only targets https://graphql.anilist.co;
//   • caps body/query/variable sizes and validates variable types;
//   • caches successful responses in the isolate;
//   • applies a conservative per-isolate upstream limit below AniList's 30/min.
//
// The caller still owns all ReelHouse query strings and response mapping; this
// function returns the upstream JSON/status unchanged.

const AL_ENDPOINT = "https://graphql.anilist.co";
const UA = "ReelHouse/1.0 (+https://reelhouse.me)";
const MAX_BODY_BYTES = 64_000;
const MAX_QUERY_BYTES = 20_000;
const MAX_VARIABLES_BYTES = 8_000;
const MAX_CACHE_ENTRIES = 250;
const UPSTREAM_LIMIT_PER_MINUTE = 24;
const UPSTREAM_TIMEOUT_MS = 12_000;
const DEFAULT_TTL_SECONDS = 300;
const MAX_TTL_SECONDS = 3_600;

type CacheEntry = {
  expiresAt: number;
  status: number;
  body: string;
  contentType: string;
  rateLimit: Record<string, string>;
};

const cache = new Map<string, CacheEntry>();
let windowStartedAt = 0;
let upstreamCalls = 0;

function json(status: number, payload: unknown, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extra,
    },
  });
}

function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function upstreamHeaders(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of [
    "x-ratelimit-limit",
    "x-ratelimit-remaining",
    "x-ratelimit-reset",
    "retry-after",
  ]) {
    const value = headers.get(name);
    if (value) out[name] = value;
  }
  return out;
}

function takeUpstreamSlot(): boolean {
  const now = Date.now();
  if (now - windowStartedAt >= 60_000) {
    windowStartedAt = now;
    upstreamCalls = 0;
  }
  if (upstreamCalls >= UPSTREAM_LIMIT_PER_MINUTE) return false;
  upstreamCalls += 1;
  return true;
}

function cacheGet(key: string): CacheEntry | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expiresAt <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  // Refresh insertion order for a cheap LRU approximation.
  cache.delete(key);
  cache.set(key, hit);
  return hit;
}

function cacheSet(key: string, entry: CacheEntry): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, entry);
}

async function cacheKey(query: string, variables: unknown): Promise<string> {
  const raw = `${query}\n${JSON.stringify(variables)}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function validVariables(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const allowed = new Set([
    "search",
    "perPage",
    "page",
    "sort",
    "genres",
    "startDateGreater",
    "startDateLess",
    "id",
    "ids",
  ]);
  for (const [key, raw] of Object.entries(value)) {
    if (!allowed.has(key)) return false;
    if ((key === "id" || key === "perPage" || key === "page") && !Number.isInteger(raw)) {
      return false;
    }
    if (key === "id" && ((raw as number) < 1 || (raw as number) > 1_000_000_000)) return false;
    if (key === "perPage" && ((raw as number) < 1 || (raw as number) > 50)) return false;
    if (key === "page" && ((raw as number) < 1 || (raw as number) > 500)) return false;
    if (key === "search" && (typeof raw !== "string" || raw.length < 1 || raw.length > 120)) {
      return false;
    }
    if (key === "sort" && (typeof raw !== "string" || raw.length > 40)) return false;
    if (key === "startDateGreater" || key === "startDateLess") {
      // AniList's FuzzyDateInt is YYYYMMDD as an integer (not an ISO string).
      if (!Number.isInteger(raw) || (raw as number) < 19000101 || (raw as number) > 21001231) {
        return false;
      }
    }
    if (key === "genres") {
      // AniList has 18 genres; the browse UI can select any combination.
      if (!Array.isArray(raw) || raw.length > 20) return false;
      if (!raw.every((genre) => typeof genre === "string" && genre.length <= 40)) return false;
    }
    if (key === "ids") {
      if (!Array.isArray(raw) || raw.length > 20) return false;
      if (!raw.every((id) => Number.isInteger(id) && id > 0 && id <= 1_000_000_000)) {
        return false;
      }
    }
  }
  return true;
}

function validTtl(value: unknown): number {
  if (value === undefined) return DEFAULT_TTL_SECONDS;
  if (!Number.isInteger(value) || (value as number) < 60 || (value as number) > MAX_TTL_SECONDS) {
    return NaN;
  }
  return value as number;
}

Deno.serve(async (request) => {
  const secret = Deno.env.get("ANILIST_RELAY_SECRET")?.trim() ?? "";
  if (!secret) return json(503, { errors: [{ message: "relay_not_configured" }] });
  if (request.method !== "POST") {
    return json(405, { errors: [{ message: "method_not_allowed" }] }, { Allow: "POST" });
  }
  if (!constantTimeEqual(request.headers.get("x-reelhouse-relay-secret") ?? "", secret)) {
    return json(401, { errors: [{ message: "unauthorized" }] });
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return json(413, { errors: [{ message: "body_too_large" }] });
  }

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    return json(413, { errors: [{ message: "body_too_large" }] });
  }
  let body: { query?: unknown; variables?: unknown; ttlSeconds?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return json(400, { errors: [{ message: "invalid_json" }] });
  }

  if (typeof body?.query !== "string" || body.query.length > MAX_QUERY_BYTES) {
    return json(400, { errors: [{ message: "invalid_query" }] });
  }
  const query = body.query.trim();
  if (!/^query\b/i.test(query) || /\b(mutation|subscription)\b/i.test(query)) {
    return json(400, { errors: [{ message: "only_queries_allowed" }] });
  }
  if (!/\btype\s*:\s*ANIME\b/.test(query) || /__(schema|type)\b/.test(query)) {
    return json(400, { errors: [{ message: "query_not_allowed" }] });
  }
  if (!validVariables(body.variables)) {
    return json(400, { errors: [{ message: "invalid_variables" }] });
  }
  if (JSON.stringify(body.variables).length > MAX_VARIABLES_BYTES) {
    return json(413, { errors: [{ message: "variables_too_large" }] });
  }
  const ttl = validTtl(body.ttlSeconds);
  if (!Number.isFinite(ttl)) {
    return json(400, { errors: [{ message: "invalid_ttl" }] });
  }

  const key = await cacheKey(query, body.variables);
  const cached = cacheGet(key);
  if (cached) {
    return new Response(cached.body, {
      status: cached.status,
      headers: {
        "Content-Type": cached.contentType,
        "Cache-Control": "no-store",
        "X-Relay-Cache": "HIT",
        "X-Relay-Upstream-Status": String(cached.status),
        ...cached.rateLimit,
      },
    });
  }

  if (!takeUpstreamSlot()) {
    return json(
      429,
      { errors: [{ message: "relay_rate_limited" }] },
      { "Retry-After": "30", "X-Relay-Cache": "MISS" }
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  let upstream: Response;
  let upstreamText: string;
  try {
    upstream = await fetch(AL_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": UA,
      },
      body: JSON.stringify({ query, variables: body.variables }),
      signal: controller.signal,
    });
    upstreamText = await upstream.text();
  } catch (error) {
    return json(
      error instanceof Error && error.name === "AbortError" ? 504 : 502,
      { errors: [{ message: "anilist_unreachable" }] },
      { "Retry-After": "5" }
    );
  } finally {
    clearTimeout(timeout);
  }

  const rateLimit = upstreamHeaders(upstream.headers);
  let parsed: { data?: unknown; errors?: unknown } | null = null;
  try {
    parsed = JSON.parse(upstreamText);
  } catch {
    // pass through malformed responses rather than caching them
  }
  const cacheable = upstream.ok && parsed?.data != null && !parsed.errors;
  if (cacheable) {
    cacheSet(key, {
      expiresAt: Date.now() + ttl * 1000,
      status: upstream.status,
      body: upstreamText,
      contentType: upstream.headers.get("content-type") ?? "application/json; charset=utf-8",
      rateLimit,
    });
  }

  return new Response(upstreamText, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Relay-Cache": "MISS",
      "X-Relay-Upstream-Status": String(upstream.status),
      ...rateLimit,
    },
  });
});
