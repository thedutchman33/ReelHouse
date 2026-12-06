// ---------------------------------------------------------------------------
// ReelHouse — Cloudflare Workers entry point.
//
// Responsibilities, in order:
//   1. Make the deployment's vars/secrets visible as `process.env` (the shared
//      data modules read them exactly as they did on Node).
//   2. Route /api/* to the catalog endpoints or to a ported Next.js handler.
//   3. Apply the same security headers next.config.mjs set.
//   4. Hand everything else to the static-assets layer, which serves the SPA
//      build and falls back to index.html for client routes.
//
// What this Worker deliberately does NOT do: render HTML, hold user data in
// memory, or touch a filesystem. Both keep it inside the Free plan's 10 ms CPU
// budget and make every request stateless and horizontally free.
// ---------------------------------------------------------------------------
import {
  hero,
  heroArt,
  heroArtBatch,
  home,
  homeRow,
  health,
  media,
  trailers,
} from "./api/catalog";
import {
  games,
  releaseCalendar,
  releaseCalendarEpisodes,
  releaseWeek,
  watchPlan,
} from "./api/sections";
import { livePlan, ottCatalog, ottIndex } from "./api/ott";
import { h2h, player, roster, teamH2H } from "./api/cricket-stats";

import { cachedResponse, json, withinCounter } from "./lib/cache";
import { SECURITY_HEADERS } from "./lib/headers";
import { drainSetCookies, runWithRequest } from "./shims/next-headers";

export interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  API_RATE_LIMITER?: RateLimit;
  SITE_URL?: string;
  [key: string]: unknown;
}

/** Vars/secrets are mirrored onto process.env once per isolate. */
let envReady = false;
function exposeEnv(env: Env): void {
  if (envReady) return;
  const target = globalThis.process?.env;
  if (!target) return;
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === "string" && target[key] === undefined) target[key] = value;
  }
  envReady = true;
}

function secure(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of SECURITY_HEADERS) {
    if (!headers.has(key)) headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** Paths that must never consume the visitor's API allowance. */
const RATE_LIMIT_EXEMPT = new Set(["/api/health"]);
/** Keep in sync with the `ratelimits` block in wrangler.jsonc. */
const RATE_LIMIT_MAX = 200;
const RATE_LIMIT_WINDOW_SECONDS = 60;

function rateLimitResponse(): Response {
  return json(
    { error: "rate_limited", retryAfter: RATE_LIMIT_WINDOW_SECONDS },
    {
      status: 429,
      headers: { "Retry-After": String(RATE_LIMIT_WINDOW_SECONDS) },
    }
  );
}

/**
 * Free-plan abuse guard for /api/*.
 *
 * The binding counts per Cloudflare location and is approximate, so this stops
 * scrapers and runaway loops rather than enforcing an exact quota. Anonymous
 * visitors are keyed by IP; without the header (local dev, tests) the check is
 * skipped so every local request does not share one bucket. A limiter failure
 * fails open: the API must not go down because its guard did.
 */
async function rateLimited(
  request: Request,
  env: Env,
  url: URL
): Promise<Response | null> {
  const limiter = env.API_RATE_LIMITER;
  if (!limiter || RATE_LIMIT_EXEMPT.has(url.pathname)) return null;
  const ip = request.headers.get("cf-connecting-ip");
  if (!ip) return null;

  // Cache API counter first: the binding is allowed to be approximate, and at
  // some locations it never rejects at all, so this is the guard that actually
  // returns 429 for a sustained burst.
  const allowed = await withinCounter(
    "api",
    ip,
    RATE_LIMIT_MAX,
    RATE_LIMIT_WINDOW_SECONDS
  );
  if (!allowed) return rateLimitResponse();

  if (limiter) {
    try {
      const { success } = await limiter.limit({ key: ip });
      if (!success) return rateLimitResponse();
    } catch (error) {
      console.error("rate limiter failed:", error);
    }
  }

  return null;
}

async function handleApi(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  url: URL
): Promise<Response> {
  const { pathname } = url;

  if (pathname === "/api/health") {
    return health({
      ratelimit: Boolean(env.API_RATE_LIMITER),
      clientIp: Boolean(request.headers.get("cf-connecting-ip")),
    });
  }
  if (pathname === "/api/home") return home(request, ctx);
  if (pathname === "/api/home/hero") return hero(request, ctx);
  if (pathname === "/api/home/hero-art") return heroArtBatch(request, ctx, url);
  const heroArtMatch = /^\/api\/home\/hero-art\/([^/]+)\/([^/]+)$/.exec(pathname);
  if (heroArtMatch) {
    return heroArt(request, ctx, {
      type: decodeURIComponent(heroArtMatch[1]),
      id: decodeURIComponent(heroArtMatch[2]),
    });
  }
  const homeRowMatch = /^\/api\/home\/rows\/([A-Za-z0-9-]+)$/.exec(pathname);
  if (homeRowMatch) return homeRow(request, ctx, { key: homeRowMatch[1] });
  if (pathname === "/api/trailers") return trailers(request, ctx);
  if (pathname === "/api/games") return games(request, ctx);
  if (pathname === "/api/release-week") return releaseWeek(request, ctx);
  if (pathname === "/api/release-calendar") return releaseCalendar(request, ctx);
  if (pathname === "/api/release-calendar/episodes") {
    return releaseCalendarEpisodes(request, ctx);
  }
  if (pathname === "/api/watch-plan") return watchPlan(request, ctx);
  if (pathname === "/api/ott") return ottIndex(request, ctx);
  if (pathname === "/api/live-plan") return livePlan(request, ctx);

  // Cricket statistics read split static assets rather than the 19 MB index.
  if (pathname === "/api/cricket/stats/roster") return roster(request, ctx, env);
  if (pathname === "/api/cricket/stats/player") return player(request, ctx, env);
  if (pathname === "/api/cricket/stats/h2h") return h2h(request, ctx, env);
  if (pathname === "/api/cricket/stats/team-h2h") return teamH2H(request, ctx, env);

  const ottMatch = /^\/api\/ott\/([^/]+)$/.exec(pathname);
  if (ottMatch) {
    return ottCatalog(request, ctx, { id: decodeURIComponent(ottMatch[1]) });
  }

  const mediaMatch = /^\/api\/media\/([^/]+)\/([^/]+)$/.exec(pathname);
  if (mediaMatch) {
    return media(request, ctx, {
      type: decodeURIComponent(mediaMatch[1]),
      id: decodeURIComponent(mediaMatch[2]),
    });
  }

  // The registry pulls in all 34 ported route modules. Loading it lazily keeps
  // Worker startup to the catalog endpoints only, so global-scope parsing cost
  // is paid by the first request that actually needs a ported route.
  const { resolveRoute, methodsFor } = await import("./api/registry");
  const resolved = resolveRoute(request.method, pathname);
  if (!resolved) {
    const allowed = methodsFor(pathname);
    if (allowed.length > 0) {
      return new Response(JSON.stringify({ error: "method_not_allowed" }), {
        status: 405,
        headers: { "Content-Type": "application/json", Allow: allowed.join(", ") },
      });
    }
    return json({ error: "not_found", path: pathname }, { status: 404 });
  }

  const load = async () =>
    resolved.handler(request, { params: Promise.resolve(resolved.params) });

  // Cache lookup first. The stored entry carries the route's own TTL, so a
  // hit is served without executing the handler at all. (It used to run the
  // handler first to read its Cache-Control, then discard the response on a
  // hit — a full route execution per "HIT".)
  return cachedResponse(request, ctx, load);
}

/**
 * Copy a response body into memory before it leaves the handler.
 *
 * Workers forbid one request from consuming a stream created by another. Two
 * ported route modules build a module-level `NextResponse` and reuse it for
 * every unauthenticated call — a perfectly normal Next.js pattern, but its body
 * stream belongs to whichever request first read it. Buffering removes the
 * whole class of problem (and lets us add headers safely).
 */
async function materialize(response: Response): Promise<Response> {
  if (!response.body) return response;
  const body = await response.arrayBuffer();
  const headers = new Headers(response.headers);
  headers.delete("Content-Length");
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function withCookies(response: Response): Promise<Response> {
  const buffered = await materialize(response);
  const setCookies = drainSetCookies();
  if (setCookies.length === 0) return secure(buffered);
  const headers = new Headers(buffered.headers);
  for (const cookie of setCookies) headers.append("Set-Cookie", cookie);
  return secure(
    new Response(buffered.body, {
      status: buffered.status,
      statusText: buffered.statusText,
      headers,
    })
  );
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    exposeEnv(env);
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/")) {
      const limited = await rateLimited(request, env, url);
      if (limited) return secure(limited);

      const response = await runWithRequest(request, () => handleApi(request, env, ctx, url));
      return withCookies(response);
    }

    if (url.pathname.startsWith("/auth/")) {
      const { handleAuth } = await import("./api/auth");
      const response = await runWithRequest(request, () => handleAuth(request, env));
      return withCookies(response);
    }

    // Static assets, including the SPA fallback for client routes.
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
