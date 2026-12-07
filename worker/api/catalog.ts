// ---------------------------------------------------------------------------
// Catalog endpoints.
//
// On Vercel these were Server Component data calls (ISR). Here they are two
// JSON endpoints the SPA fetches, backed by the *same* `src/lib/tmdb.ts`
// functions, so the payloads are identical to what the server rendered before.
//
// This is the 7reels pattern applied to Reelhouse's own data layer: the browser
// asks for exactly the slice it needs, the Worker does no rendering, and the
// response is cached at the edge with stale-while-revalidate.
// ---------------------------------------------------------------------------
import {
  getHeroArt,
  getHeroBase,
  getHomeRow,
  getMediaDetail,
  getTrailerFeed,
  getWatchProviders,
  isLiveMetadata,
} from "@/lib/tmdb";
import { parseTrailerKind, parseTrailerPage } from "@/lib/trailers";
import { getMoctaleTrailerFeed } from "@/lib/moctale-trailers-server";
import type { MediaType } from "@/types";
import { isHomeRowKey } from "@/lib/home-rows";
import { cachedJson, json } from "../lib/cache";

const MEDIA_TYPES: readonly MediaType[] = ["movie", "tv", "anime"];

/**
 * GET /api/home — the frame (hero, OTT rail, live flag). Rows are separate
 * requests: composing all twelve here cost 31–64 ms CPU on a miss, over the
 * Free plan's 10 ms limit.
 *
 * The hero list is folded in: it is one TMDB call, and it was a second request
 * on every home load whose only purpose was to unblock the artwork fetches.
 */
export async function home(request: Request, ctx: ExecutionContext): Promise<Response> {
  // Fifteen minutes, not five: the hero is TMDB's weekly trending list and the
  // rail is the daily watch-provider directory, so nothing here changes inside
  // a 15-minute window. Every miss runs two TMDB calls and costs ~7 ms of the
  // 10 ms budget; every hit costs well under 1 ms.
  return cachedJson(request, ctx, { ttl: 900, stale: 86400 }, async () => {
    const [providers, items] = await Promise.all([
      getWatchProviders("US"),
      getHeroBase(),
    ]);
    return json(
      { providers, live: isLiveMetadata(), hero: { items } },
      { ttl: 900, stale: 86400 }
    );
  });
}

/** GET /api/home/hero — the slide list, without the heavier artwork calls. */
export async function hero(request: Request, ctx: ExecutionContext): Promise<Response> {
  return cachedJson(request, ctx, { ttl: 300, stale: 3600 }, async () => {
    const items = await getHeroBase();
    return json({ items }, { ttl: 300, stale: 3600 });
  });
}

/** GET /api/home/hero-art/:type/:id — certification + logo for one slide. */
export async function heroArt(
  request: Request,
  ctx: ExecutionContext,
  params: { type: string; id: string }
): Promise<Response> {
  const type = params.type as MediaType;
  const id = Number(params.id);
  if (!MEDIA_TYPES.includes(type) || !Number.isFinite(id) || id <= 0) {
    return json({ error: "bad_request" }, { status: 400 });
  }
  return cachedJson(request, ctx, { ttl: 3600, stale: 86400 }, async () => {
    return json(await getHeroArt(type, id), { ttl: 3600, stale: 86400 });
  });
}

/** One batched hero-art lookup: the hero's logos/certifications in one call. */
const HERO_ART_LIMIT = 6;

export async function heroArtBatch(
  request: Request,
  ctx: ExecutionContext,
  url: URL
): Promise<Response> {
  const seen = new Set<string>();
  const entries: Array<{ type: MediaType; id: number; key: string }> = [];
  for (const part of (url.searchParams.get("items") ?? "").split(",")) {
    const [type, idPart] = part.split(":");
    const id = Number(idPart);
    if (!MEDIA_TYPES.includes(type as MediaType) || !Number.isFinite(id) || id <= 0) {
      continue;
    }
    const key = `${type}:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({ type: type as MediaType, id, key });
    if (entries.length === HERO_ART_LIMIT) break;
  }
  if (entries.length === 0) return json({ art: {} }, { ttl: 60 });

  return cachedJson(request, ctx, { ttl: 3600, stale: 86400 }, async () => {
    const results = await Promise.all(
      entries.map(async (entry) => [entry.key, await getHeroArt(entry.type, entry.id)] as const)
    );
    return json({ art: Object.fromEntries(results) }, { ttl: 3600, stale: 86400 });
  });
}

/** GET /api/home/rows/:key — one row, so each invocation stays inside the CPU budget. */
export async function homeRow(
  request: Request,
  ctx: ExecutionContext,
  params: { key: string }
): Promise<Response> {
  const key = params.key;
  if (!isHomeRowKey(key)) return json({ error: "not_found" }, { status: 404 });
  // Policy is per row, because a row's rebuild cost is not its refresh rate:
  //   trending / top10 — TMDB day and week feeds, genuinely fast-moving.
  //   the rest         — rankings and genre shelves TMDB itself refreshes daily.
  //   doomsday         — a fixed sixteen-title list that costs sixteen TMDB
  //                      reads (11 ms CPU, the only row over the limit), yet its
  //                      content barely moves, so six hours is honest.
  // A miss is 5–11 ms of CPU; a hit is under 1 ms. On the Free plan the miss
  // rate is what decides whether an invocation survives, so the slow rows must
  // not re-derive themselves every five minutes per edge location.
  const ttl = key === "doomsday" ? 21600 : key === "trending" || key === "top10" ? 300 : 1800;
  return cachedJson(request, ctx, { ttl, stale: 86400 }, async () => {
    const row = await getHomeRow(key);
    if (!row) return json({ error: "not_found" }, { status: 404 });
    // The card rail never renders an overview, and the synopsis is the bulk of
    // each row's bytes. Detail responses keep it; rows do not ship it.
    const items = row.items.map(({ overview: _overview, ...item }) => item);
    return json({ ...row, items }, { ttl, stale: 86400 });
  });
}

/** GET /api/media/:type/:id — one title's full detail payload. */
export async function media(
  request: Request,
  ctx: ExecutionContext,
  params: { type: string; id: string }
): Promise<Response> {
  const type = params.type as MediaType;
  const id = Number(params.id);
  if (!MEDIA_TYPES.includes(type) || !Number.isFinite(id) || id <= 0) {
    return json({ error: "bad_request" }, { status: 400 });
  }
  return cachedJson(request, ctx, { ttl: 3600, stale: 86400 }, async () => {
    const detail = await getMediaDetail(type, id);
    if (!detail) return json({ error: "not_found" }, { status: 404 });
    return json(detail, { ttl: 3600, stale: 86400 });
  });
}

/** GET /api/trailers?type=all|movie|tv&page=1 */
export async function trailers(
  request: Request,
  ctx: ExecutionContext
): Promise<Response> {
  const url = new URL(request.url);
  const kind = parseTrailerKind(url.searchParams.get("type") ?? undefined);
  const page = parseTrailerPage(url.searchParams.get("page") ?? undefined);
  // The Moctale scrape is the slowest cold miss on the site (3–5 s). The feed
  // changes a few times a day, so a 3-hour window keeps most visitors on a HIT
  // while SWR refreshes in the background.
  return cachedJson(request, ctx, { ttl: 10800, stale: 86400 }, async () => {
    // Same order as the page used on Vercel: Moctale's community-ordered feed
    // first, TMDB as the documented fallback when the session is unavailable.
    const feed =
      (await getMoctaleTrailerFeed(kind, page)) ?? (await getTrailerFeed(kind, page));
    return json(feed, { ttl: 10800, stale: 86400 });
  });
}

/**
 * GET /api/health — cheap liveness probe for the deployment checklist.
 * Reports only whether each integration is configured, never a value.
 */
export function health(
  edge: { ratelimit?: boolean; clientIp?: boolean } = {}
): Response {
  return json(
    {
      ok: true,
      runtime: "cloudflare-workers",
      config: {
        tmdb: Boolean(process.env.TMDB_API_KEY?.trim()),
        supabase: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()),
        moctale: Boolean(process.env.MOCTALE_COOKIE?.trim()),
        opensubtitles: Boolean(process.env.OPENSUBTITLES_API_KEY?.trim()),
      },
      // Deployment diagnostics, not secrets: is the rate-limit binding present,
      // and does the request carry the client IP the limiter keys on?
      edge: {
        ratelimit: Boolean(edge.ratelimit),
        clientIp: Boolean(edge.clientIp),
      },
    },
    { ttl: 0 }
  );
}
