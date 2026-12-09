// ---------------------------------------------------------------------------
// Watch route (/watch/:type/:id).
//
// The playback plan is requested at the same time as the title: it needs only
// type/id/season/episode, so chaining it behind /api/media added a full round
// trip before the player could mount on a phone.
// ---------------------------------------------------------------------------
import PlaybackContainer from "@/components/playback/PlaybackContainer";
import type { Media, MediaSummary, Season } from "@/types";
import type { PlaybackPlan } from "@/lib/playback/types";
import { useApi } from "../lib/api";
import { usePageTitle } from "../lib/page-title";
import { useSearchParams } from "next/navigation";
import { WatchSkeleton } from "../components/RouteSkeleton";
import { NotFoundView } from "./misc";

export function WatchPage({ type, id }: { type: string; id: string }) {
  const params = useSearchParams();
  const season = params.get("s") ?? "";
  const episode = params.get("e") ?? "";
  const startAt = params.get("t") ?? "";
  const { data: media, error } = useApi<Media>(`/api/media/${type}/${id}`);
  usePageTitle(media ? `${media.title} Watch | REELHOUSE` : null);
  // <PlaybackContainer> reads `providers` (the configured servers) and
  // `candidates` (their expanded URLs), so the plan type is PlaybackPlan — not
  // the old {servers} shape, which left the picker empty.
  const { data: plan } = useApi<PlaybackPlan>(
    `/api/watch-plan?type=${type}&id=${id}&s=${season}&e=${episode}`
  );

  if (error) return <NotFoundView />;
  if (!media || !plan) return <WatchSkeleton />;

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
  const seasons: Season[] = type === "movie" ? [] : media.seasons ?? [];
  const seasonNum = Number(season) || seasons[0]?.seasonNumber || 1;
  const epNum = Number(episode) || 1;
  const seconds = Number(startAt);

  return (
    <div className="red-accent">
      <PlaybackContainer
        type={type as Media["type"]}
        media={summary}
        detail={media}
        overview={media.overview}
        runtime={media.runtime}
        seasons={seasons}
        plan={plan}
        initialSeasonNumber={type === "movie" ? undefined : seasonNum}
        initialEpisodeNumber={type === "movie" ? undefined : epNum}
        initialSeconds={Number.isFinite(seconds) && seconds > 0 ? seconds : undefined}
        backHref={`/${type}/${media.tmdbId}`}
      />
    </div>
  );
}
