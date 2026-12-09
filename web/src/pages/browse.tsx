// ---------------------------------------------------------------------------
// Browse routes (/browse, /movies, /tv-shows, /anime).
// ---------------------------------------------------------------------------
import BrowseView from "@/components/browse/BrowseView";
import { useApi } from "../lib/api";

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
