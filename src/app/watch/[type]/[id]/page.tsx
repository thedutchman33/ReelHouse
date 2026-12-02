import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PlaybackContainer from "@/components/playback/PlaybackContainer";
import { getMediaDetail } from "@/lib/tmdb";
import { getPlaybackPlan } from "@/lib/providers";
import type { MediaSummary, MediaType } from "@/types";

type SearchParams = { [key: string]: string | string[] | undefined };

function isMediaType(t: string): t is MediaType {
  return t === "movie" || t === "tv" || t === "anime";
}

function num(v: string | string[] | undefined): number {
  return Number(Array.isArray(v) ? v[0] : v);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}): Promise<Metadata> {
  const { type, id } = await params;
  if (!isMediaType(type)) return { title: "Watch" };
  const media = await getMediaDetail(type, Number(id));
  // Reference tab-title format: "Inception Watch | 7REELS".
  return { title: media ? `${media.title} Watch` : "Watch" };
}

export default async function WatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ type: string; id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { type, id } = await params;
  const sp = await searchParams;
  if (!isMediaType(type)) notFound();
  const tmdbId = Number(id);
  if (!Number.isFinite(tmdbId)) notFound();

  const media = await getMediaDetail(type, tmdbId);
  if (!media) notFound();
  // Deliberately no Moctale scrape here. This route is per request (?s/?e/?t),
  // so awaiting it put the scrape (~0.8–1.1s cold) in front of the player.
  // PlaybackContainer fetches the same snapshot from /api/moctale/snapshot and
  // fills its insights card in below the player.

  const summary: MediaSummary = {
    id: media.id,
    tmdbId: media.tmdbId,
    type: media.type,
    title: media.title,
    posterUrl: media.posterUrl,
    backdropUrl: media.backdropUrl,
    rating: media.rating,
    releaseDate: media.releaseDate,
    genres: media.genres,
    overview: media.overview,
    resolvedTmdbId: media.resolvedTmdbId,
  };

  const seasons = type !== "movie" ? media.seasons ?? [] : [];

  // Resolve the starting season/episode from ?s/?e (TV only), falling back to
  // the first available episode. The player takes over navigation from here.
  let seasonNum: number | undefined;
  let epNum: number | undefined;
  if (type !== "movie") {
    seasonNum = num(sp.s);
    epNum = num(sp.e);
    if (!Number.isFinite(seasonNum) || !Number.isFinite(epNum)) {
      // Seasons are metadata here (episodes load per season in the client) —
      // the default is simply the first season, episode 1.
      seasonNum = seasons[0]?.seasonNumber ?? 1;
      epNum = 1;
    }
  }

  // Every provider that could serve this title, priority-ordered. The container
  // renders whichever one is selected; with no provider configured that is
  // Reelhouse's own built-in player surface, exactly as before.
  // Anime: providers split by id space — AniList-based ({anilistId}) always
  // play; TMDB-based ones ({tmdbId}) need the resolved TMDB match, and anime
  // FILMS ride the provider movie endpoints with the TMDB movie id. Chain
  // seasons carry their own resolved match, so gating follows the season.
  const playingSeason = seasons.find((s) => s.seasonNumber === seasonNum);
  const plan = await getPlaybackPlan(type, tmdbId, seasonNum, epNum, {
    animeMovie: type === "anime" && seasons.length === 0,
    animeTmdbId:
      (type === "anime" ? playingSeason?.resolvedTmdbId ?? media.resolvedTmdbId : media.resolvedTmdbId) ??
      null,
  });

  const t = num(sp.t);
  const initialSeconds = Number.isFinite(t) && t > 0 ? t : undefined;

  return (
    <div className="red-accent">
      <PlaybackContainer
      type={type}
      media={summary}
      detail={media}
      overview={media.overview}
      runtime={media.runtime}
      seasons={seasons}
      plan={plan}
      initialSeasonNumber={seasonNum}
      initialEpisodeNumber={epNum}
      initialSeconds={initialSeconds}
      backHref={`/${type}/${tmdbId}`}
      />
    </div>
  );
}
