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
  getHeroItems,
  getHomeRows,
  getMediaDetail,
  getTrailerFeed,
  getWatchProviders,
  isLiveMetadata,
} from "@/lib/tmdb";
import { parseTrailerKind, parseTrailerPage } from "@/lib/trailers";
import { getMoctaleTrailerFeed } from "@/lib/moctale-trailers-server";
import type { MediaType } from "@/types";
import { cachedJson, json } from "../lib/cache";

const MEDIA_TYPES: readonly MediaType[] = ["movie", "tv", "anime"];

/** GET /api/home — everything the home page needs, in one round trip. */
export async function home(request: Request, ctx: ExecutionContext): Promise<Response> {
  return cachedJson(request, ctx, { ttl: 300, stale: 3600 }, async () => {
    const [hero, rows, providers] = await Promise.all([
      getHeroItems(),
      getHomeRows(),
      getWatchProviders("US"),
    ]);
    return json(
      { hero, rows, providers, live: isLiveMetadata() },
      { ttl: 300, stale: 3600 }
    );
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
  return cachedJson(request, ctx, { ttl: 1800, stale: 86400 }, async () => {
    // Same order as the page used on Vercel: Moctale's community-ordered feed
    // first, TMDB as the documented fallback when the session is unavailable.
    const feed =
      (await getMoctaleTrailerFeed(kind, page)) ?? (await getTrailerFeed(kind, page));
    return json(feed, { ttl: 1800, stale: 86400 });
  });
}

/**
 * GET /api/health — cheap liveness probe for the deployment checklist.
 * Reports only whether each integration is configured, never a value.
 */
export function health(): Response {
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
    },
    { ttl: 0 }
  );
}
