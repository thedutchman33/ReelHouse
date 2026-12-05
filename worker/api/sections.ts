// ---------------------------------------------------------------------------
// Section endpoints.
//
// These three payloads used to be produced during server rendering. Moving them
// behind JSON endpoints is what lets those pages ship as static assets while the
// data stays identical.
// ---------------------------------------------------------------------------
import { getBrowserGames } from "@/lib/games";
import { getReleaseCalendarMonth, getReleaseWeekCount } from "@/lib/release-calendar";
import { monthForOffset, parseMonthOffset } from "@/lib/calendar";
import { getMediaDetail } from "@/lib/tmdb";
import { getPlaybackPlan } from "@/lib/providers";
import type { MediaType } from "@/types";
import { cachedJson, json } from "../lib/cache";

/** GET /api/games */
export function games(request: Request, ctx: ExecutionContext): Promise<Response> {
  return cachedJson(request, ctx, { ttl: 1800, stale: 86400 }, async () => {
    const feed = await getBrowserGames();
    return json(feed, { ttl: 1800, stale: 86400 });
  });
}

/** GET /api/release-week — the count badge on My List. */
export function releaseWeek(request: Request, ctx: ExecutionContext): Promise<Response> {
  return cachedJson(request, ctx, { ttl: 1800, stale: 86400 }, async () => {
    const weekCount = await getReleaseWeekCount();
    return json({ weekCount }, { ttl: 1800, stale: 86400 });
  });
}

/** GET /api/release-calendar?m=<month offset> */
export function releaseCalendar(request: Request, ctx: ExecutionContext): Promise<Response> {
  const offset = parseMonthOffset(new URL(request.url).searchParams.get("m"));
  const month = monthForOffset(offset);
  return cachedJson(request, ctx, { ttl: 1800, stale: 86400 }, async () => {
    const data = await getReleaseCalendarMonth(month);
    return json(data, { ttl: 1800, stale: 86400 });
  });
}

/**
 * GET /api/watch-plan?type=&id=&s=&e=
 *
 * The watch page used to resolve its provider plan during rendering. It is the
 * same call, made by the Worker instead, so the player receives the identical
 * plan object.
 */
export async function watchPlan(request: Request, ctx: ExecutionContext): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const type = params.get("type") as MediaType | null;
  const id = Number(params.get("id"));
  if (!type || !["movie", "tv", "anime"].includes(type) || !Number.isFinite(id)) {
    return json({ error: "bad_request" }, { status: 400 });
  }
  return cachedJson(request, ctx, { ttl: 600, stale: 3600 }, async () => {
    const media = await getMediaDetail(type, id);
    if (!media) return json({ error: "not_found" }, { status: 404 });

    const seasons = type === "movie" ? [] : media.seasons ?? [];
    const requestedSeason = Number(params.get("s"));
    const requestedEpisode = Number(params.get("e"));
    const seasonNumber = Number.isFinite(requestedSeason) && requestedSeason > 0
      ? requestedSeason
      : seasons[0]?.seasonNumber ?? 1;
    const episodeNumber = Number.isFinite(requestedEpisode) && requestedEpisode > 0
      ? requestedEpisode
      : 1;
    const playingSeason = seasons.find((season) => season.seasonNumber === seasonNumber);

    const plan = await getPlaybackPlan(type, id, seasonNumber, episodeNumber, {
      animeMovie: type === "anime" && seasons.length === 0,
      animeTmdbId:
        (type === "anime"
          ? playingSeason?.resolvedTmdbId ?? media.resolvedTmdbId
          : media.resolvedTmdbId) ?? null,
    });
    return json(plan, { ttl: 600, stale: 3600 });
  });
}
