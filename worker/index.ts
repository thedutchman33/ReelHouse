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
import { hero, heroArt, home, homeRow, health, media, trailers } from "./api/catalog";
import {
  games,
  releaseCalendar,
  releaseWeek,
  watchPlan,
} from "./api/sections";
import { livePlan, ottCatalog, ottIndex } from "./api/ott";
import { h2h, player, roster, teamH2H } from "./api/cricket-stats";

import { cachedJson, json } from "./lib/cache";
import { drainSetCookies, runWithRequest } from "./shims/next-headers";

export interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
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

// --- Security headers (ported from next.config.mjs) ------------------------
const FRAME_SOURCES = [
  "'self'",
  "https://embed.vidrift.net",
  "https://rozgarlelo.modiplay.xyz",
  "https://streams.iqsmartgames.com",
  "https://vidbolt.xyz",
  "https://vidcore.org",
  "https://vidfast.vc",
  "https://vidlink.pro",
  "https://vidly.pro",
  "https://vidnest.fun",
  "https://vidout.pages.dev",
  "https://vidreal.cc",
  "https://vidrock.net",
  "https://vidsrc.sh",
  "https://vidy.st",
  "https://thedaddy.li",
  "https://westreamf1.st",
  "https://westreamf1.com",
  "https://flyembed.sbs",
  "https://www.flyembed.sbs",
  "https://flyembed.cfd",
  "https://www.flyembed.cfd",
  "https://embdlol.st",
  "https://embexex.cfd",
  "https://taifood-blog.asia",
  "https://ch.nexa.st",
  "https://streamfree.top",
  "https://embed.st",
  "https://videocdn-4726.website",
  "https://hakunamatata5.org",
  "https://junkieembeds.pages.dev",
  "https://pushembdz.store",
  "https://strmfree.st",
  "https://cdnlivetv.tv",
  "https://xemzi.s.gy",
  "https://alpha.flive.dpdns.org",
  "https://beta.flive.dpdns.org",
  "https://dlstreams.top",
  "https://embedsports.top",
  "https://newball.pages.dev",
  "https://dekhobhai.pages.dev",
].join(" ");

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https://image.tmdb.org https://img.youtube.com https://i.ytimg.com https://*.ytimg.com https://yt3.googleusercontent.com https://lh3.googleusercontent.com https://*.googleusercontent.com https://media.moctale.in https://images.icc-cricket.com https://www.bcci.tv https://raw.githubusercontent.com https://archive.org https://*.archive.org https://*.anilist.co",
  "font-src 'self' https://fonts.gstatic.com data:",
  "connect-src 'self' blob: https://*.supabase.co wss://*.supabase.co",
  "media-src 'self' blob:",
  `frame-src ${FRAME_SOURCES}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const SECURITY_HEADERS: Array<[string, string]> = [
  ["X-Content-Type-Options", "nosniff"],
  ["Referrer-Policy", "strict-origin-when-cross-origin"],
  ["X-Frame-Options", "SAMEORIGIN"],
  ["X-DNS-Prefetch-Control", "on"],
  ["Strict-Transport-Security", "max-age=63072000; includeSubDomains"],
  ["Permissions-Policy", "camera=(), microphone=(), geolocation=(), browsing-topics=()"],
  ["Content-Security-Policy", CSP],
];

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

/**
 * Cache a ported handler's response at the edge using the policy the handler
 * itself declared. Anything marked private/no-store is never stored.
 */
function edgePolicy(headers: Headers): { ttl: number; stale: number } | null {
  const cc = headers.get("Cache-Control") ?? "";
  if (!cc || /\bno-store\b|\bprivate\b/i.test(cc)) return null;
  const smax = /s-maxage=(\d+)/i.exec(cc);
  const max = /max-age=(\d+)/i.exec(cc);
  const swr = /stale-while-revalidate=(\d+)/i.exec(cc);
  const ttl = Number(smax?.[1] ?? max?.[1] ?? 0);
  if (!ttl) return null;
  return { ttl, stale: Number(swr?.[1] ?? 0) };
}

async function handleApi(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  url: URL
): Promise<Response> {
  const { pathname } = url;

  if (pathname === "/api/health") return health();
  if (pathname === "/api/home") return home(request, ctx);
  if (pathname === "/api/home/hero") return hero(request, ctx);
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

  const response = await resolved.handler(request, { params: Promise.resolve(resolved.params) });
  const policy = edgePolicy(response.headers);
  if (!policy || request.method !== "GET") return response;

  // Re-run the handler through the cache wrapper so repeat requests are served
  // from the edge. The wrapper re-issues the request, which is cheap: handlers
  // are pure reads for GET.
  return cachedJson(request, ctx, policy, async () => response);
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
