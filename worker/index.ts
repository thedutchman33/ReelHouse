// ---------------------------------------------------------------------------
// ReelHouse — Cloudflare Workers entry point.
//
// Responsibilities, in order:
//   1. Make the deployment's vars/secrets visible as `process.env` (the shared
//      data modules read them exactly as they did on Node).
//   2. Refuse restricted titles (DMCA registry) before anything else runs.
//   3. Route /api/* to the catalog endpoints or to a ported Next.js handler.
//   4. Apply the same security headers next.config.mjs set.
//   5. Hand everything else to the static-assets layer, which serves the SPA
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
  homeRowsAll,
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

import { restrictedContentResponse } from "@/lib/content-restrictions";
import { cachedResponse, json, peekCached } from "./lib/cache";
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

// ---------------------------------------------------------------------------
// Per-route link previews.
//
// The SPA is a single document, so every client route inherits index.html's
// <head> and therefore its Open Graph card. Routes listed here get their own
// card: the Worker takes the request first (see `run_worker_first` in
// wrangler.jsonc), pulls that same built index.html from the asset layer and
// rewrites only the preview tags. The body is untouched, so the client router
// still boots exactly as before — no second HTML file to keep in sync with the
// hashed bundle names.
//
// Cards are JPEG only. WhatsApp's image fetcher is the strictest consumer of
// these and renders JPEG reliably; images stay 1200x630 and well under its
// 300 KB practical ceiling.
interface RoutePreview {
  title: string;
  description: string;
  url: string;
  image: string;
  imageAlt: string;
}

const ROUTE_PREVIEWS: Record<string, RoutePreview> = {
  // ReVibe — the music-app landing page served by the same SPA shell.
  "/revibe": {
    title: "ReVibe | REELHOUSE",
    description:
      "ReVibe — a free music player for Android, iOS, Windows, macOS and Linux. Ad-free playback, synced lyrics, casting and offline listening on every screen.",
    url: "https://reelhouse.me/revibe",
    image: "https://reelhouse.me/og-revibe.jpg",
    imageAlt: "ReVibe — no ads, no clutter, just your music",
  },
  // Doomsday — the countdown and the numbered Marvel watch order.
  "/doomsday": {
    title: "Prepare for Doomsday | REELHOUSE",
    description:
      "The countdown to Doomsday and the complete Marvel watch order — 17 films and shows to finish before Doomsday.",
    url: "https://reelhouse.me/doomsday",
    image: "https://reelhouse.me/og-doomsday.jpg?v=2",
    imageAlt: "Doomsday — the countdown and the complete watch order",
  },
};

async function withRoutePreview(
  request: Request,
  env: Env,
  url: URL,
  preview: RoutePreview
): Promise<Response> {
  const shell = await env.ASSETS.fetch(
    new Request(new URL("/", url), {
      headers: { accept: "text/html", "user-agent": request.headers.get("user-agent") ?? "" },
    })
  );
  // Anything other than the SPA document (a 404, a redirect to a real file) is
  // served as-is: a preview is never worth inventing a page for.
  if (!shell.ok || !(shell.headers.get("content-type") ?? "").includes("text/html")) {
    return secure(shell);
  }

  const setAttribute = (name: string, value: string) => ({
    element(element: HTMLRewriterElement) {
      element.setAttribute(name, value);
    },
  });

  const rewritten = new HTMLRewriter()
    .on("title", {
      element(element) {
        element.setInnerContent(preview.title);
      },
    })
    .on('meta[name="description"]', setAttribute("content", preview.description))
    .on('meta[property="og:title"]', setAttribute("content", preview.title))
    .on('meta[property="og:description"]', setAttribute("content", preview.description))
    .on('meta[property="og:url"]', setAttribute("content", preview.url))
    .on('meta[property="og:image"]', setAttribute("content", preview.image))
    .on('meta[property="og:image:alt"]', setAttribute("content", preview.imageAlt))
    .on('meta[name="twitter:title"]', setAttribute("content", preview.title))
    .on('meta[name="twitter:description"]', setAttribute("content", preview.description))
    .on('meta[name="twitter:image"]', setAttribute("content", preview.image))
    .on('link[rel="canonical"]', setAttribute("href", preview.url))
    .transform(shell);

  // The rewrite changes the document, so the asset layer's ETag no longer
  // describes it.
  const headers = new Headers(rewritten.headers);
  headers.delete("etag");
  return secure(
    new Response(rewritten.body, {
      status: rewritten.status,
      statusText: rewritten.statusText,
      headers,
    })
  );
}

/** Paths that must never consume the visitor's API allowance. */
const RATE_LIMIT_EXEMPT = new Set(["/api/health"]);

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

  try {
    const { success } = await limiter.limit({ key: ip });
    if (success) return null;
  } catch (error) {
    console.error("rate limiter failed:", error);
    return null;
  }

  return json(
    { error: "rate_limited", retryAfter: 60 },
    { status: 429, headers: { "Retry-After": "60" } }
  );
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
  if (pathname === "/api/home/rows/all") return homeRowsAll();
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
  // Buffering is only needed to merge Set-Cookie onto the response. Doing it
  // unconditionally copied every API body into memory (the home payload is
  // ~200 KB) on a plan where CPU is metered in milliseconds.
  const setCookies = drainSetCookies();
  if (setCookies.length === 0) return secure(response);
  const buffered = await materialize(response);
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

    // Restricted-content gate. Runs before rate limiting, API routing and the
    // static-asset fallback, so a restricted title can neither boot the SPA nor
    // reach a title-specific API. The response is a generic 410 with no
    // complaint details (see src/lib/content-restrictions.ts).
    const restricted = restrictedContentResponse(url);
    if (restricted) return secure(restricted);

    if (url.pathname.startsWith("/api/")) {
      // A cache hit performs no upstream work, so it must not consume the
      // visitor's abuse allowance. Without this, the home page alone (fourteen
      // requests) burned a 200-per-minute bucket in a few visits even when
      // every response came from the edge cache. Only misses are limited now.
      if (request.method === "GET") {
        const hit = await peekCached(request);
        if (hit) return secure(hit);
      }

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

    // Routes with their own Open Graph card (`run_worker_first` sends them
    // here instead of straight to the asset layer).
    const preview = ROUTE_PREVIEWS[url.pathname.replace(/\/+$/, "")];
    if (preview) return withRoutePreview(request, env, url, preview);

    // Static assets, including the SPA fallback for client routes.
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
