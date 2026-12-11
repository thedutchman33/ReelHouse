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
import { HOME_ROW_KEYS, homeRowPath, isHomeRowKey } from "@/lib/home-rows";
import { cachedJson, json, readCached } from "../lib/cache";
import { CACHE_POLICY, wireCacheControl } from "../lib/cache-policy";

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
  // Six hours: the frame is the hero list plus the daily watch-provider
  // directory, so it is cached for the same window as the rows beside it. Every
  // miss runs two TMDB calls and costs ~7 ms of the 10 ms budget; a hit is under
  // 1 ms.
  return cachedJson(request, ctx, CACHE_POLICY.catalogue, async () => {
    const [providers, items] = await Promise.all([
      getWatchProviders("US"),
      getHeroBase(),
    ]);
    return json(
      { providers, live: isLiveMetadata(), hero: { items } },
      CACHE_POLICY.catalogue
    );
  });
}

/** GET /api/home/hero — the slide list, without the heavier artwork calls. */
export async function hero(request: Request, ctx: ExecutionContext): Promise<Response> {
  return cachedJson(request, ctx, CACHE_POLICY.catalogue, async () => {
    const items = await getHeroBase();
    return json({ items }, CACHE_POLICY.catalogue);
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
  return cachedJson(request, ctx, CACHE_POLICY.catalogue, async () => {
    return json(await getHeroArt(type, id), CACHE_POLICY.catalogue);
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

  return cachedJson(request, ctx, CACHE_POLICY.catalogue, async () => {
    const results = await Promise.all(
      entries.map(async (entry) => [entry.key, await getHeroArt(entry.type, entry.id)] as const)
    );
    return json({ art: Object.fromEntries(results) }, CACHE_POLICY.catalogue);
  });
}

/**
 * GET /api/home/rows/all — every home row that is already at the edge.
 *
 * The home page used to issue twelve row requests. Once the cache is warm they
 * are cheap, but the browser still pays twelve round trips and the page may
 * invoke the Worker twelve times when the CDN entry for a row is missing.
 *
 * This endpoint is deliberately cache-only: it never calls TMDB. Each row is
 * read from the Cache API and spliced into one JSON body, so its CPU cost is
 * the assembly only. Rows that are absent (or past their stale window) are
 * reported in `missing`, and the client fetches just those individually, which
 * populates the cache for the next visitor.
 *
 * The response may only be cached for as long as the youngest row in it: an
 * aggregate must not stretch a row's freshness contract.
 */
export async function homeRowsAll(): Promise<Response> {
  const rows: string[] = [];
  const missing: string[] = [];
  let remaining = Number.POSITIVE_INFINITY;

  for (const rowKey of HOME_ROW_KEYS) {
    const entry = await readCached(
      new Request(new URL(homeRowPath(rowKey), "https://reelhouse.rows"))
    );
    // Only fresh rows are aggregated. A stale row is reported as missing so
    // the client's individual request serves it and schedules its refresh;
    // otherwise the aggregate could keep a row past its window alive for as
    // long as the CDN cached the aggregate.
    if (!entry || entry.age > entry.ttl) {
      missing.push(rowKey);
      continue;
    }
    // The stored body is already JSON. Splicing it as text avoids parsing and
    // re-stringifying twelve rows, which is real CPU on the Free plan.
    const body = await entry.response.text();
    rows.push(`${JSON.stringify(rowKey)}:${body}`);
    remaining = Math.min(remaining, entry.ttl - entry.age);
  }

  // A partial aggregate must never be pinned by the CDN: the next visitor
  // would keep receiving the same gaps. A complete one is cached only for the
  // weakest row's remaining freshness.
  const ttl = missing.length === 0 && Number.isFinite(remaining)
    ? Math.max(0, Math.floor(remaining))
    : 0;
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": wireCacheControl({ ttl, stale: 0 }),
    "X-RH-Cache": missing.length === 0 ? "HIT" : "PARTIAL",
  });
  return new Response(
    `{"rows":{${rows.join(",")}},"missing":${JSON.stringify(missing)}}`,
    { status: 200, headers }
  );
}

/** GET /api/home/rows/:key — one row, so each invocation stays inside the CPU budget. */
export async function homeRow(
  request: Request,
  ctx: ExecutionContext,
  params: { key: string }
): Promise<Response> {
  const key = params.key;
  if (!isHomeRowKey(key)) return json({ error: "not_found" }, { status: 404 });
  // Six hours for every row: the home page is cached as one unit, so a row with
  // a shorter window would only make the shelves disagree with each other. A
  // miss is 5–11 ms of CPU and a hit is under 1 ms, which also keeps the Free
  // plan's invocations inside their budget per edge location.
  return cachedJson(request, ctx, CACHE_POLICY.catalogue, async () => {
    const row = await getHomeRow(key);
    if (!row) return json({ error: "not_found" }, { status: 404 });
    // The card rail never renders an overview, and the synopsis is the bulk of
    // each row's bytes. Detail responses keep it; rows do not ship it.
    const items = row.items.map(({ overview: _overview, ...item }) => item);
    return json({ ...row, items }, CACHE_POLICY.catalogue);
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
  return cachedJson(request, ctx, CACHE_POLICY.catalogue, async () => {
    const detail = await getMediaDetail(type, id);
    if (!detail) return json({ error: "not_found" }, { status: 404 });
    return json(detail, CACHE_POLICY.catalogue);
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
  return cachedJson(request, ctx, CACHE_POLICY.catalogue, async () => {
    // Same order as the page used on Vercel: Moctale's community-ordered feed
    // first, TMDB as the documented fallback when the session is unavailable.
    const feed =
      (await getMoctaleTrailerFeed(kind, page)) ?? (await getTrailerFeed(kind, page));
    return json(feed, CACHE_POLICY.catalogue);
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
