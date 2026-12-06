// ---------------------------------------------------------------------------
// Catalog pages.
//
// Each one is the same composition the Next.js page used — identical components,
// identical props, identical wrapper classes — with `await dataFn()` replaced by
// a client fetch of the endpoint that now wraps the same data function.
// ---------------------------------------------------------------------------
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Hero from "@/components/hero/Hero";
import MediaRow from "@/components/media/MediaRow";
import ContinueWatching from "@/components/media/ContinueWatching";
import MyShowsRail from "@/components/media/MyShowsRail";
import MyFeedRow from "@/components/media/MyFeedRow";
import OttRow from "@/components/ott/OttRow";
import MoreOnReelhouse from "@/components/home/MoreOnReelhouse";
import SafetyNotice from "@/components/common/SafetyNotice";
import BrowseView from "@/components/browse/BrowseView";
import SearchClient from "@/components/search/SearchClient";
import DetailContent from "@/components/detail/DetailContent";
import TrailersView from "@/components/trailers/TrailersView";
import PlaybackContainer from "@/components/playback/PlaybackContainer";
import type { Media, MediaRow as RowType, MediaSummary, Season } from "@/types";
import type { PlaybackPlan } from "@/lib/playback/types";
import { HOME_ROW_KEYS } from "@/lib/home-rows";
import { apiGet, useApi } from "../lib/api";
import { usePageTitle } from "../lib/page-title";
import { DetailSkeleton, WatchSkeleton } from "../components/RouteSkeleton";
import { NotFoundView } from "./misc";

const ROW_EYEBROWS: Record<string, string> = {
  trending: "Most Watched",
  top10: "Ranked Today",
  topIndia: "India Rankings",
  bollywood: "From India",
  doomsday: "Marvel Watch Order",
  anime: "Japanese Animation",
  new: "Just Arrived",
  acclaimed: "Highest Rated",
  scifi: "Genre Spotlight",
  action: "Genre Spotlight",
  thriller: "Genre Spotlight",
  feelgood: "Genre Spotlight",
};

interface HomePayload {
  providers: Parameters<typeof OttRow>[0]["providers"];
  live: boolean;
  hero: { items: MediaSummary[] };
}

interface HeroArt {
  certification: string | null;
  logoUrl: string | null;
}

export function HomePage() {
  const [attempt, setAttempt] = useState(0);
  const { data, loading, error } = useApi<HomePayload>("/api/home", attempt);
  const [art, setArt] = useState<Record<string, HeroArt>>({});
  const [rows, setRows] = useState<RowType[]>([]);

  // Hero slides arrive with the frame; logos/certifications are merged in as
  // their single batched request lands, so the hero paints without waiting.
  const hero = useMemo(() => {
    const items = data?.hero?.items ?? [];
    return items.map((item) => {
      const hit = art[`${item.type}:${item.tmdbId}`];
      if (!hit) return item;
      return {
        ...item,
        certification: hit.certification ?? undefined,
        logoUrl: hit.logoUrl ?? undefined,
      };
    });
  }, [data, art]);

  // One request for every slide's artwork instead of one per slide.
  useEffect(() => {
    const keys = (data?.hero?.items ?? [])
      .filter((item) => item.tmdbId)
      .map((item) => `${item.type}:${item.tmdbId}`);
    if (!keys.length) return;

    const controller = new AbortController();
    let alive = true;
    apiGet<{ art: Record<string, HeroArt> }>(
      `/api/home/hero-art?items=${encodeURIComponent(keys.join(","))}`,
      controller.signal
    )
      .then((payload) => {
        if (!alive) return;
        setArt((current) => ({ ...current, ...payload.art }));
      })
      .catch(() => {
        // Logos and certifications are decoration: the text title stays.
      });

    return () => {
      alive = false;
      controller.abort();
    };
  }, [data]);

  // Rows start at mount instead of waiting for /api/home, so the hero request
  // is no longer a serial hop in front of them. Each row is still its own
  // Worker invocation: together they would exceed the Free plan's CPU budget.
  useEffect(() => {
    setRows([]);
    const controller = new AbortController();
    let alive = true;
    for (const key of HOME_ROW_KEYS) {
      apiGet<RowType>(`/api/home/rows/${key}`, controller.signal)
        .then((row) => {
          if (!alive || !row.items?.length) return;
          setRows((current) =>
            current.some((entry) => entry.key === row.key) ? current : [...current, row]
          );
        })
        .catch(() => {
          // An empty/failed row simply stays absent; the rest of the page is fine.
        });
    }
    return () => {
      alive = false;
      controller.abort();
    };
  }, [attempt]);

  const layout = useMemo(() => {
    const byKey = new Map(rows.map((row) => [row.key, row]));
    const ordered = HOME_ROW_KEYS.map((key) => byKey.get(key)).filter(
      (row): row is RowType => Boolean(row)
    );
    return {
      editors: ordered.find((row) => row.key === "editors"),
      main: ordered.filter((row) => row.key !== "editors"),
    };
  }, [rows]);

  if (loading || !data || !hero.length) {
    if (!loading && (error || !data?.hero?.items?.length)) {
      return (
        <div className="container-rh flex min-h-[70vh] flex-col items-center justify-center py-24 text-center">
          <p className="eyebrow">Reelhouse</p>
          <h1 className="mt-2 font-display text-4xl uppercase tracking-wide text-white sm:text-5xl">
            The projector stalled
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
            We could not load the catalogue. Check your connection and try again.
          </p>
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            className="btn-primary mt-6"
          >
            Try again
          </button>
        </div>
      );
    }
    return (
      <div className="container-rh py-24">
        <div className="h-8 w-56 animate-pulse rounded bg-white/10" />
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 12 }).map((_, index) => (
            <div key={index} className="aspect-[2/3] animate-pulse rounded-lg bg-white/5" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="red-accent -mt-[var(--rh-nav-h)]">
        <Hero items={hero} />
      </div>

      <div className="red-accent relative z-10 mt-7 pb-10 sm:mt-8">
        <ContinueWatching />
        <MyShowsRail />
        <OttRow providers={data.providers} />
        <SafetyNotice />
        <MoreOnReelhouse />
        <MyFeedRow />

        {!data.live && (
          <div className="container-rh mb-8">
            <p className="rounded-xl border border-accent/25 bg-accent/10 px-4 py-2.5 text-sm text-accent/90">
              You&apos;re viewing the <strong className="font-semibold">built-in sample catalog</strong>.
              Add a free <code className="rounded bg-black/30 px-1">TMDB_API_KEY</code> to the Worker
              to load live movie &amp; TV data.
            </p>
          </div>
        )}

        {layout.main.map((row) => (
          <MediaRow key={row.key} row={row} eyebrow={ROW_EYEBROWS[row.key]} />
        ))}

        {layout.editors && (
          <section aria-label="Discover" className="mt-4">
            <div className="container-rh">
              <p className="eyebrow">Discover</p>
              <div className="mt-1 flex items-center gap-4">
                <h2 className="font-display text-3xl uppercase tracking-wide text-text sm:text-4xl">
                  Movies
                </h2>
                <div className="h-px flex-1 bg-white/10" />
              </div>
            </div>
            <div className="mt-4">
              <MediaRow row={layout.editors} eyebrow="Editor's Choices" />
            </div>
          </section>
        )}
      </div>
    </>
  );
}

/**
 * The Cloudflare bundle cannot resolve browse providers through the server-only
 * TMDB helper, so fetch the same provider directory the home page and /ott use
 * and pass it into the shared browse shell. The empty first value keeps the
 * page rendering while that small request is in flight.
 */
function BrowseRoute(props: {
  type: "all" | "movie" | "tv" | "anime";
  title: string;
  subtitle: string;
}) {
  const { data } = useApi<{
    providers: { id: number; name: string; logoUrl: string }[];
  }>("/api/ott");
  return <BrowseView {...props} providers={data?.providers ?? []} />;
}

export function MoviesPage() {
  return (
    <BrowseRoute
      type="movie"
      title="Movies"
      subtitle="Films only - filter by genre, decade, age rating, runtime and more."
    />
  );
}

export function TvShowsPage() {
  return (
    <BrowseRoute
      type="tv"
      title="TV Shows"
      subtitle="Series only - filter by genre, decade, age rating, language and more."
    />
  );
}

export function AnimePage() {
  return (
    <BrowseRoute
      type="anime"
      title="Anime"
      subtitle="Japanese animation - films and series together, filter by genre, decade and sort order."
    />
  );
}

export function BrowsePage() {
  return (
    <BrowseRoute
      type="all"
      title="Browse"
      subtitle="Films and series together - filter by type, genre, decade, age rating, language and more."
    />
  );
}

export function SearchPage() {
  const params = useSearchParams();
  const query = params.get("q") ?? "";
  usePageTitle(query ? `Search Results for ${query} | REELHOUSE` : "Search | REELHOUSE");
  return <SearchClient initialQuery={query} />;
}

export function DetailPage({ type, id }: { type: string; id: string }) {
  const { data, error, loading } = useApi<Media>(`/api/media/${type}/${id}`);
  usePageTitle(data ? `${data.title} | REELHOUSE` : null);
  // The Moctale snapshot is a separate, slow scrape on purpose: the detail page
  // used to await it during SSR (~1.1s cold), which is exactly the latency this
  // migration removes. It fills in below the fold once it arrives.
  const { data: moctale } = useApi<Parameters<typeof DetailContent>[0]["moctale"]>(
    data ? `/api/moctale/snapshot?type=${type}&id=${id}` : null
  );
  if (loading) return <DetailSkeleton />;
  if (error || !data) return <NotFoundView />;
  return (
    <div className="red-accent">
      <DetailContent media={data} moctale={moctale ?? null} />
    </div>
  );
}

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
    media ? `/api/watch-plan?type=${type}&id=${id}&s=${season}&e=${episode}` : null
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

export function TrailerFeedPage() {
  const params = useSearchParams();
  const kind = params.get("type") ?? "all";
  const page = params.get("page") ?? "1";
  const { data, loading } = useApi<Parameters<typeof TrailersView>[0]["feed"]>(
    `/api/trailers?type=${encodeURIComponent(kind)}&page=${encodeURIComponent(page)}`
  );

  return (
    <div className="red-accent relative isolate min-h-screen overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(900px_520px_at_75%_-14%,rgba(225,29,42,0.1),transparent_68%)]" />
      </div>

      <div className="container-rh pb-16 pt-[calc(var(--rh-nav-h)+1.5rem)]">
        <header className="mx-auto w-full max-w-[610px]">
          <h1 className="font-display text-4xl font-black uppercase leading-none tracking-wide text-white sm:text-5xl">
            Trailers
          </h1>
        </header>

        <div className="mt-6">
          {data ? (
            <TrailersView feed={data} kind={kind as "all" | "movie" | "tv"} />
          ) : (
            loading && (
              <div className="mx-auto grid w-full max-w-[610px] gap-6">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="aspect-video animate-pulse rounded-xl bg-white/5" />
                ))}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}

/** Small helper used by pages that need a one-off fetch on mount. */
export { apiGet };
