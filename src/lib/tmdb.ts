import "server-only";

import { cache } from "react";
import { BROWSE_PAGES_PER_VIEW, DURATION_OPTIONS } from "@/lib/browse";
import type { BrowseFilters, BrowseSort, BrowseType } from "@/lib/browse";
import { MOCK_MEDIA } from "@/lib/mock";
import {
  TRAILERS_PER_PAGE,
  fallbackTrailerFeed,
  pickDetailTrailerOptions,
  pickFullTrailerVideo,
  sortTrailersNewest,
} from "@/lib/trailers";
import { mediaId } from "@/lib/utils";
import { isRestrictedMedia } from "@/lib/content-restrictions";
import { HOME_ROW_KEYS, HOME_ROW_TITLES, type HomeRowKey } from "@/lib/home-rows";
import type {
  Episode,
  Media,
  MediaRow,
  MediaSummary,
  MediaType,
  Season,
  TrailerFeed,
  TrailerFeedItem,
  TrailerKind,
  UpcomingEpisode,
} from "@/types";
import { ANILIST_GENRES, anilistBrowse, anilistDetail, anilistSearch, anilistTrending } from "@/lib/anilist";

// ---------------------------------------------------------------------------
// Metadata source.
//
// If TMDB_API_KEY (v3 key or v4 read token) is present we fetch live from
// TMDB. Otherwise we serve the built-in mock catalog so the app runs with no
// setup. Either way the UI only sees the internal Media/MediaSummary shapes.
//
// `import "server-only"` guarantees this module can never be bundled into a
// client component — the key stays server-side (PRD §10 / analysis §10).
// ---------------------------------------------------------------------------

const TMDB_KEY = process.env.TMDB_API_KEY?.trim();
const USE_LIVE = Boolean(TMDB_KEY);
const IMG_BASE = process.env.TMDB_IMAGE_BASE?.trim() || "https://image.tmdb.org/t/p";
// API host is overridable so deployments on networks that block the canonical
// api.themoviedb.org (some ISPs do) can point at TMDB's identical `api.tmdb.org`
// alias with no code change. Mirrors the TMDB_IMAGE_BASE override above.
const API_BASE = process.env.TMDB_API_BASE?.trim() || "https://api.themoviedb.org/3";

const img = (path: string | null | undefined, size: string): string | undefined =>
  path ? `${IMG_BASE}/${size}${path}` : undefined;

// ------------------------------- MOCK PATH ---------------------------------

const toSummary = (m: Media): MediaSummary => ({
  id: m.id,
  tmdbId: m.tmdbId,
  type: m.type,
  title: m.title,
  posterUrl: m.posterUrl,
  backdropUrl: m.backdropUrl,
  rating: m.rating,
  releaseDate: m.releaseDate,
  genres: m.genres,
  overview: m.overview,
});

const byRating = (a: Media, b: Media) => (b.rating ?? 0) - (a.rating ?? 0);
const byDate = (a: Media, b: Media) =>
  (b.releaseDate ?? "").localeCompare(a.releaseDate ?? "");

const hasGenre = (m: Media, genres: string[]) =>
  m.genres.some((g) => genres.includes(g));

function mockHomeRows(): MediaRow[] {
  const all = MOCK_MEDIA;
  const summaries = all.map(toSummary);

  // A stable "trending" interleave of series and films.
  const movies = summaries.filter((m) => m.type === "movie");
  const tv = summaries.filter((m) => m.type === "tv");
  const trending: MediaSummary[] = [];
  const max = Math.max(movies.length, tv.length);
  for (let i = 0; i < max; i++) {
    if (tv[i]) trending.push(tv[i]);
    if (movies[i]) trending.push(movies[i]);
  }

  const rows: MediaRow[] = [
    { key: "trending", title: "Trending Now", items: trending.slice(0, 12) },
    {
      key: "top10",
      title: "Top 10 This Week",
      ranked: true,
      items: [...all].sort(byRating).slice(0, 10).map(toSummary),
    },
    {
      key: "anime",
      title: "Anime",
      items: all.filter((m) => hasGenre(m, ["Animation"])).map(toSummary),
    },
    {
      key: "new",
      title: "New & Popular",
      items: [...all].sort(byDate).slice(0, 12).map(toSummary),
    },
    {
      key: "action",
      title: "Action & Adventure",
      items: all.filter((m) => hasGenre(m, ["Action", "Adventure"])).map(toSummary),
    },
    {
      key: "scifi",
      title: "Sci-Fi & Fantasy",
      items: all.filter((m) => hasGenre(m, ["Sci-Fi", "Fantasy"])).map(toSummary),
    },
    {
      key: "acclaimed",
      title: "Critically Acclaimed",
      items: all.filter((m) => (m.rating ?? 0) >= 7.7).sort(byRating).map(toSummary),
    },
    {
      key: "thriller",
      title: "Thrillers & Mystery",
      items: all.filter((m) => hasGenre(m, ["Thriller", "Mystery", "Horror"])).map(toSummary),
    },
    {
      key: "feelgood",
      title: "Comedy & Feel-Good",
      items: all.filter((m) => hasGenre(m, ["Comedy", "Romance", "Family"])).map(toSummary),
    },
  ];

  return rows.map((r) => ({ ...r, items: r.items.map(compactForCard) })).filter((r) => r.items.length > 0);
}

function mockHero(): MediaSummary[] {
  const picks = ["tv-90102", "movie-90001", "movie-90004", "movie-90013", "tv-90101"];
  return picks
    .map((id) => MOCK_MEDIA.find((m) => m.id === id))
    .filter((m): m is Media => Boolean(m))
    .map(toSummary);
}

function mockRecommendations(m: Media): MediaSummary[] {
  return MOCK_MEDIA.filter((o) => o.id !== m.id && hasGenre(o, m.genres))
    .sort(byRating)
    .slice(0, 12)
    .map(toSummary);
}

function mockSearch(query: string): MediaSummary[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return MOCK_MEDIA.filter(
    (m) =>
      m.title.toLowerCase().includes(q) ||
      m.genres.some((g) => g.toLowerCase().includes(q))
  ).map(toSummary);
}

// ------------------------------- LIVE PATH ---------------------------------

// Minimal genre id → name map (movie + tv) for mapping list endpoints.
const TMDB_GENRES: Record<number, string> = {
  28: "Action", 12: "Adventure", 16: "Animation", 35: "Comedy", 80: "Crime",
  99: "Documentary", 18: "Drama", 10751: "Family", 14: "Fantasy", 36: "History",
  27: "Horror", 10402: "Music", 9648: "Mystery", 10749: "Romance",
  878: "Sci-Fi", 10770: "TV Movie", 53: "Thriller", 10752: "War", 37: "Western",
  10759: "Action", 10762: "Kids", 10763: "News", 10764: "Reality",
  10765: "Sci-Fi", 10766: "Soap", 10767: "Talk", 10768: "War & Politics",
};

// Network timeout for one TMDB request. Undici's connect timeout is 10s; a
// dead or blocked CDN should cost the page about half that.
const TMDB_TIMEOUT_MS = 5000;

/**
 * How many TMDB requests may be in flight at once per isolate.
 *
 * Cloudflare Workers (Free included) allow only six simultaneous outgoing
 * connections per invocation. A page like /browse fans out more than that, so
 * the extras queue inside this limiter — and because the 5s AbortSignal below
 * starts only after a slot is acquired, a queued call cannot time out before
 * it runs. Four leaves two connections for the non-TMDB calls in the same
 * request (AniList, watch providers). Node/Vercel keeps its previous
 * unbounded behaviour.
 */
const IS_WORKERS_RUNTIME =
  typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair !== "undefined";
const TMDB_MAX_CONCURRENCY = IS_WORKERS_RUNTIME ? 4 : Number.POSITIVE_INFINITY;

let tmdbActive = 0;

/**
 * Run one TMDB request once a concurrency slot is free. The caller's timeout
 * clock must start inside `run`, not while waiting here.
 *
 * Waiters poll instead of parking a resolver in a module-level queue: an
 * isolate serves many requests, and resolving a promise that another request
 * parked made the Workers runtime cancel the waiting request as a cross-request
 * continuation (visible as a hung request and an intermittent 500).
 */
async function withTmdbSlot<T>(run: () => Promise<T>): Promise<T> {
  // Every wake-up is CPU, and a fan-out like the doomsday row queues sixteen
  // calls through four slots, so a fixed 4 ms poll spent milliseconds just
  // re-checking. Back off to 16 ms: a slot frees when a fetch completes
  // (~150-400 ms), which is far coarser than either interval.
  let pollMs = 4;
  while (tmdbActive >= TMDB_MAX_CONCURRENCY) {
    await new Promise<void>((resolve) => setTimeout(resolve, pollMs));
    pollMs = Math.min(pollMs * 2, 16);
  }
  tmdbActive += 1;
  try {
    return await run();
  } finally {
    tmdbActive -= 1;
  }
}

async function tmdb<T = any>(
  path: string,
  params: Record<string, string> = {},
  revalidate = 60 * 30
): Promise<T | null> {
  if (!TMDB_KEY) return null;
  const url = new URL(`${API_BASE}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  const headers: Record<string, string> = { accept: "application/json" };
  // v4 read tokens are JWTs (contain dots); v3 keys go in the query string.
  if (TMDB_KEY.includes(".")) headers.authorization = `Bearer ${TMDB_KEY}`;
  else url.searchParams.set("api_key", TMDB_KEY);

  const request = () =>
    fetch(url, {
      headers,
      next: { revalidate },
      signal: AbortSignal.timeout(TMDB_TIMEOUT_MS),
    });

  return withTmdbSlot(async () => {
    const startedAt = Date.now();
    let res: Response;
    try {
      res = await request();
    } catch {
      // One retry for network-level failures (DNS, connect/TLS timeouts), but
      // only when the first attempt failed fast. A request that already burned
      // the full timeout will not recover and would double the page's wait.
      if (Date.now() - startedAt >= TMDB_TIMEOUT_MS - 500) return null;
      try {
        res = await request();
      } catch {
        return null;
      }
    }

    if (!res.ok) return null;
    try {
      return (await res.json()) as T;
    } catch {
      return null;
    }
  });
}

function liveSummary(raw: any, forcedType?: MediaType): MediaSummary | null {
  const type: MediaType = forcedType ?? (raw.media_type === "tv" || raw.name ? "tv" : "movie");
  const tmdbId = raw.id as number;
  if (!tmdbId) return null;
  const title = raw.title || raw.name || "Untitled";
  const genres: string[] = Array.isArray(raw.genre_ids)
    ? Array.from(new Set(raw.genre_ids.map((g: number) => TMDB_GENRES[g]).filter(Boolean)))
    : [];
  return {
    id: mediaId(type, tmdbId),
    tmdbId,
    type,
    title,
    posterUrl: img(raw.poster_path, "w500"),
    backdropUrl: img(raw.backdrop_path, "w1280"),
    rating: raw.vote_average || undefined,
    releaseDate: raw.release_date || raw.first_air_date || undefined,
    genres,
    overview: raw.overview || undefined,
    // Raw genre ids + original language — the search API uses these to drop
    // TMDB anime entries that duplicate an AniList result.
    genreIds: Array.isArray(raw.genre_ids) ? raw.genre_ids : undefined,
    originalLanguage: raw.original_language || undefined,
  };
}

function liveList(data: any, forcedType?: MediaType): MediaSummary[] {
  const results = data?.results ?? [];
  return results
    .filter((r: any) => r.media_type !== "person")
    .map((r: any) => liveSummary(r, forcedType))
    .filter(Boolean) as MediaSummary[];
}

// Wrapped in React's per-request cache() so the home page's parallel calls for
// the hero and the rows share ONE computation (and one set of TMDB fetches)
// within a single render, instead of running the eight-request fan-out twice.
/**
 * "Prepare for Doomsday" (reference pattern): a curated catch-up list — the
 * exact titles, in the exact order, the operator wants viewers to watch before
 * the next Avengers. Movies and series mix, so each entry carries its type.
 * Every id below was verified to resolve to exactly the title named.
 */
const DOOMSDAY_WATCH_ORDER: { id: number; type: MediaType }[] = [
  { id: 36657, type: "movie" }, // X-Men
  { id: 36658, type: "movie" }, // X2: X-Men United
  { id: 1771, type: "movie" }, // Captain America: The First Avenger
  { id: 24428, type: "movie" }, // The Avengers
  { id: 299536, type: "movie" }, // Avengers: Infinity War
  { id: 299534, type: "movie" }, // Avengers: Endgame
  { id: 84958, type: "tv" }, // Loki
  { id: 566525, type: "movie" }, // Shang-Chi and the Legend of the Ten Rings
  { id: 634649, type: "movie" }, // Spider-Man: No Way Home
  { id: 453395, type: "movie" }, // Doctor Strange in the Multiverse of Madness
  { id: 505642, type: "movie" }, // Black Panther: Wakanda Forever
  { id: 533535, type: "movie" }, // Deadpool & Wolverine
  { id: 822119, type: "movie" }, // Captain America: Brave New World
  { id: 986056, type: "movie" }, // Thunderbolts*
  { id: 617126, type: "movie" }, // The Fantastic 4: First Steps
  { id: 969681, type: "movie" }, // Spider-Man: Brand New Day
  { id: 213375, type: "tv" }, // VisionQuest
];

/** Map a raw /movie/{id} or /tv/{id} payload to a card summary. */
function rawTitleSummary(raw: any, type: MediaType): MediaSummary | null {
  if (!raw?.id) return null;
  return {
    id: mediaId(type, raw.id),
    tmdbId: raw.id,
    type,
    title: raw.title ?? raw.name ?? "Untitled",
    posterUrl: img(raw.poster_path, "w500"),
    backdropUrl: img(raw.backdrop_path, "w1280"),
    rating: raw.vote_average || undefined,
    releaseDate: raw.release_date || raw.first_air_date || undefined,
    genres: Array.isArray(raw.genres) ? raw.genres.map((g: any) => g.name) : [],
    overview: raw.overview || undefined,
  };
}

const doomsdayWatchOrder = cache(async (): Promise<MediaSummary[]> => {
  const details = await Promise.all(
    DOOMSDAY_WATCH_ORDER.map(({ id, type }) => tmdb(`/${type}/${id}`, {}, 60 * 60 * 24))
  );
  return details
    .map((d, i) => (d ? rawTitleSummary(d, DOOMSDAY_WATCH_ORDER[i].type) : null))
    .filter((m): m is MediaSummary => m !== null);
});

/**
 * Recency floor for genre/editorial rows — keeps sections feeling current.
 *
 * Computed per call, never at module scope: Cloudflare Workers freeze the clock
 * during startup, so a module-level `new Date()` evaluates to the Unix epoch
 * (`1970-01-01`). That silently made every "already released" hero compare fail
 * on the edge, and the page fell back to the sample catalogue.
 */
function threeYearsAgo(): string {
  return `${new Date().getFullYear() - 3}-01-01`;
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Row/grid cards render poster + title + year/rating only — overview text and
 * the backdrop never appear in card UIs, but they dominated the streamed HTML
 * payload (home page measured 537KB). Strip them at the source; the hero and
 * detail views fetch/keep full summaries.
 */
function compactForCard(item: MediaSummary): MediaSummary {
  return { ...item, overview: undefined, backdropUrl: undefined };
}

function rowOf(key: HomeRowKey, items: MediaSummary[], ranked = false): MediaRow | null {
  const compact = items.map(compactForCard);
  if (!compact.length) return null;
  return { key, title: HOME_ROW_TITLES[key], ...(ranked ? { ranked: true } : {}), items: compact };
}

/** One row's TMDB work. Each branch is a separate Worker invocation. */
async function buildHomeRow(key: HomeRowKey): Promise<MediaRow | null> {
  const recent = threeYearsAgo();
  const today = todayISO();

  switch (key) {
    case "trending": {
      const data = await tmdb(
        "/trending/movie/week",
        { language: "en-US", include_adult: "false" },
        60 * 15
      );
      return rowOf(key, liveList(data).slice(0, 16));
    }
    case "top10": {
      const data = await tmdb(
        "/trending/all/day",
        { language: "en-US", include_adult: "false" },
        60 * 15
      );
      return rowOf(key, liveList(data).slice(0, 10), true);
    }
    case "topIndia": {
      // TMDB's region parameter on /movie/popular — a real India-specific ranking.
      const data = await tmdb("/movie/popular", { region: "IN", language: "en-US" }, 60 * 60);
      return rowOf(key, liveList(data, "movie").slice(0, 16));
    }
    case "bollywood": {
      // Most anticipated upcoming releases, latest 7+ rated releases, and box
      // office superhits, interleaved so the row reads fresh throughout.
      const data = await tmdb(
        "/discover/movie",
        {
          with_original_language: "hi",
          sort_by: "popularity.desc",
          language: "en-US",
          include_adult: "false",
          "vote_count.gte": "1",
        },
        60 * 30
      );
      const all = liveList(data, "movie").filter((m) => m.posterUrl);
      const upcoming = all.filter((m) => (m.releaseDate ?? "") > today).slice(0, 3);
      const qualityRecent = all
        .filter(
          (m) =>
            (m.releaseDate ?? "") <= today &&
            (m.releaseDate ?? "") >= `${new Date().getFullYear() - 1}-01-01` &&
            (m.rating ?? 0) >= 7
        )
        .slice(0, 8);
      const blockbusters = all.filter((m) => (m.releaseDate ?? "") <= today).slice(0, 8);
      const seen = new Set<string>();
      const items: MediaSummary[] = [];
      for (const m of [...upcoming, ...qualityRecent, ...blockbusters]) {
        if (seen.has(m.id)) continue;
        seen.add(m.id);
        items.push(m);
        if (items.length >= 18) break;
      }
      return rowOf(key, items);
    }
    case "doomsday":
      return rowOf(key, await doomsdayWatchOrder());
    case "anime": {
      // AniList-native (trending right now); TMDB discover is only the fallback.
      const anilist = await anilistTrending(18);
      if (anilist.length) return rowOf(key, anilist);
      const [tv, movie] = await Promise.all([
        tmdb(
          "/discover/tv",
          {
            with_genres: "16",
            with_original_language: "ja",
            sort_by: "popularity.desc",
            include_adult: "false",
          },
          60 * 30
        ),
        tmdb(
          "/discover/movie",
          {
            with_genres: "16",
            with_original_language: "ja",
            sort_by: "popularity.desc",
            include_adult: "false",
          },
          60 * 30
        ),
      ]);
      return rowOf(key, interleave(liveList(tv, "tv"), liveList(movie, "movie")).slice(0, 18));
    }
    case "new": {
      const [movies, tv] = await Promise.all([
        tmdb("/movie/popular", { language: "en-US" }, 60 * 30),
        tmdb("/tv/popular", { language: "en-US" }, 60 * 30),
      ]);
      const items = [...liveList(movies, "movie"), ...liveList(tv, "tv")]
        .sort((a, b) => (b.releaseDate ?? "").localeCompare(a.releaseDate ?? ""))
        .slice(0, 16);
      return rowOf(key, items);
    }
    case "acclaimed": {
      const data = await tmdb("/movie/top_rated", { language: "en-US" }, 60 * 60);
      return rowOf(key, liveList(data, "movie").slice(0, 16));
    }
    case "editors": {
      // High-rated, but restricted to recent + enough votes.
      const data = await tmdb(
        "/discover/movie",
        {
          sort_by: "vote_average.desc",
          language: "en-US",
          "vote_count.gte": "500",
          "vote_average.gte": "7",
          "primary_release_date.gte": recent,
        },
        60 * 30
      );
      return rowOf(key, liveList(data, "movie").slice(0, 16));
    }
    case "scifi":
    case "action":
    case "feelgood": {
      const genre = key === "scifi" ? "878" : key === "action" ? "28" : "35";
      // Genre rows are recency-biased (last 3 years) so they feel current.
      const data = await tmdb(
        "/discover/movie",
        {
          with_genres: genre,
          sort_by: "popularity.desc",
          language: "en-US",
          "primary_release_date.gte": recent,
        },
        60 * 30
      );
      return rowOf(key, liveList(data, "movie").slice(0, 16));
    }
  }
}

/** One home row, with the sample catalogue as its fallback. */
export async function getHomeRow(key: HomeRowKey): Promise<MediaRow | null> {
  if (USE_LIVE) {
    const row = await buildHomeRow(key);
    if (row) return row;
  }
  return mockHomeRows().find((row) => row.key === key) ?? null;
}

export async function getHomeRows(): Promise<MediaRow[]> {
  const rows = await Promise.all(HOME_ROW_KEYS.map((key) => getHomeRow(key)));
  return rows.filter((row): row is MediaRow => Boolean(row));
}

// Watch-provider directory (TMDB /watch/providers), ordered by TMDB's own
// display priority. Real logos come from the provider records themselves.
export interface WatchProvider {
  id: number;
  name: string;
  logoUrl: string;
}

/**
 * Providers TMDB catalogs outside the US region that the operator pins onto
 * the (US-based) provider rail anyway. Every field is copied verbatim from
 * TMDB's own watch-provider list for the entry's region — never guessed.
 * Their catalog pages and Source-filter queries ride that region instead of
 * the US one (providerRegion), and the rail logo comes from the bundled
 * wordmark (TMDB only carries the square app icon).
 */
const PINNED_REGIONAL_PROVIDERS: (WatchProvider & { region: string })[] = [
  // JioHotstar — TMDB lists it under watch_region=IN only (id 2336, display
  // priority 3 in India; verified against /watch/providers/movie?watch_region=IN).
  {
    id: 2336,
    name: "JioHotstar",
    logoUrl: "https://image.tmdb.org/t/p/w300/ledoS6EgdjTNq8F1e6wubUQer18.png",
    region: "IN",
  },
];

/** Regions whose TMDB catalogs back the pinned Indian OTT providers. */
const REGIONAL_PROVIDER_REGIONS: Record<number, string> = {
  232: "IN", // Zee5
  237: "IN", // SonyLIV
  2336: "IN", // JioHotstar
};

/** The region a provider's TMDB catalog actually lives in (fallback = US). */
export function providerRegion(providerId: number, fallback = "US"): string {
  return REGIONAL_PROVIDER_REGIONS[providerId] ?? fallback;
}

export async function getWatchProviders(
  region = "US",
  kind: "movie" | "tv" = "movie"
): Promise<WatchProvider[]> {
  if (!USE_LIVE) return [];
  const data = await tmdb<{ results?: any[] }>(
    `/watch/providers/${kind}`,
    { watch_region: region },
    60 * 60 * 24
  );
  if (!data?.results?.length) return [];
  // Full list, priority-ordered — NEVER slice here. Consumers dedupe by brand
  // family afterwards, and the flagship variant ("HBO Max", not "HBO Max
  // Amazon Channel") can sit past position 100 in TMDB's ordering; a truncated
  // list loses it and the reseller wins the tiebreak instead.
  const list = data.results
    .slice()
    .sort((a, b) => (a.display_priority ?? 999) - (b.display_priority ?? 999))
    .map((p) => ({
      id: p.provider_id as number,
      name: (p.provider_name as string) ?? "Provider",
      logoUrl: p.logo_path ? img(p.logo_path, "w300") ?? "" : "",
    }))
    .filter((p) => p.logoUrl !== "");
  // Pin the regional entries into the US display list — TMDB's US catalog
  // never includes them, and the rail, directory and Source dropdown all read
  // this list. Region-aware consumers resolve their catalog via providerRegion.
  if (region === "US") {
    for (const pinned of PINNED_REGIONAL_PROVIDERS) {
      if (pinned.logoUrl && !list.some((p) => p.id === pinned.id)) {
        list.push({ id: pinned.id, name: pinned.name, logoUrl: pinned.logoUrl });
      }
    }
  }
  return list;
}

/** One page of titles for a watch provider (real provider-filtered catalog). */
export async function getProviderTitles(
  providerId: number,
  page: number,
  region = "US",
  query?: string
): Promise<MediaSummary[]> {
  if (!USE_LIVE) return [];
  const params: Record<string, string> = {
    with_watch_providers: String(providerId),
    // Pinned regional providers catalog in their own region (JioHotstar = IN).
    watch_region: providerRegion(providerId, region),
    sort_by: "popularity.desc",
    page: String(Math.max(1, page)),
  };
  const q = query?.trim();
  if (!q) {
    const data = await tmdb("/discover/movie", params);
    return liveList(data, "movie");
  }
  // A search spans both catalogs — queries like "Wednesday" or "Foundation"
  // are series, and a movie-only search would report misses for titles the
  // provider actually carries. Results interleave and cap at one page.
  const [movies, tv] = await Promise.all([
    tmdb("/discover/movie", { ...params, with_text_query: q }),
    tmdb("/discover/tv", { ...params, with_text_query: q }),
  ]);
  return interleave(liveList(movies, "movie"), liveList(tv, "tv")).slice(0, 20);
}

export async function getProviderName(
  providerId: number,
  region = "US"
): Promise<WatchProvider | null> {
  const all = await getWatchProviders(region, "movie");
  return all.find((p) => p.id === providerId) ?? null;
}

/** Map TMDB's next scheduled episode into the detail model. */
function upcomingEpisode(raw: any): UpcomingEpisode | undefined {
  const airDate = typeof raw?.air_date === "string" ? raw.air_date : "";
  const seasonNumber = Number(raw?.season_number);
  const episodeNumber = Number(raw?.episode_number);
  if (
    !airDate ||
    !Number.isInteger(seasonNumber) ||
    seasonNumber <= 0 ||
    !Number.isInteger(episodeNumber) ||
    episodeNumber <= 0
  ) {
    return undefined;
  }
  return {
    seasonNumber,
    episodeNumber,
    title: raw.name || `Episode ${episodeNumber}`,
    overview: raw.overview || undefined,
    airDate,
    stillUrl: img(raw.still_path, "w300"),
  };
}

// Wrapped in React's per-request cache(), keyed on (type, tmdbId), for the same
// reason as liveHomeRows above: every detail-ish route calls getMediaDetail()
// twice per request — once in generateMetadata and once in the page body
// (movie/[id], tv/[id], watch/[type]/[id]). Next's fetch memoization already
// collapsed the duplicate HTTP calls, but the JSON parse and the whole transform
// below still ran twice; for a series that means re-mapping every episode of up
// to eight seasons a second time. Per-request only — nothing is shared between
// requests or users.
const liveDetail = cache(async (type: MediaType, tmdbId: number): Promise<Media | null> => {
  const data = await tmdb(`/${type}/${tmdbId}`, {
    append_to_response: "credits,recommendations,videos",
  });
  if (!data) return null;

  const genres: string[] = (data.genres ?? []).map((g: any) => g.name);
  const cast = (data.credits?.cast ?? []).slice(0, 12).map((c: any) => ({
    id: c.id,
    name: c.name,
    character: c.character,
    profileUrl: img(c.profile_path, "w185"),
  }));
  const recommendations = liveList(data.recommendations, type)
    .slice(0, 12)
    .map(compactForCard);

  // Detail trailer: TMDB's YouTube trailers and teasers, newest first. When
  // Moctale has the title, DetailContent replaces this with Moctale's curated
  // `video_list`; this remains the fallback for titles outside Moctale.
  const trailerVideos = pickDetailTrailerOptions(data.videos?.results ?? []);
  const trailer = trailerVideos[0];

  // Seasons ship as METADATA only (number, name, count) with no cap —
  // long-running anime (Naruto: Shippuden's 22, One Piece's 20+) used to be
  // truncated at 8 because every season's episodes were fetched and embedded
  // here. Episodes load per season on demand (getSeasonEpisodes + /api/seasons).
  let seasons;
  if (type === "tv" && Array.isArray(data.seasons)) {
    seasons = data.seasons
      .filter((s: any) => s.season_number > 0)        .map((s: any) => ({
          seasonNumber: s.season_number as number,
          name: (s.name as string) ?? `Season ${s.season_number}`,
          episodeCount: (s.episode_count as number) ?? 0,
          airDate: typeof s.air_date === "string" ? s.air_date : undefined,
        }));
  }
  const nextEpisodeToAir = upcomingEpisode(data.next_episode_to_air);

  // Detail-hero extras, same treatment the homepage hero gets: official title
  // logo artwork + the US certification. Both helpers carry their own long
  // TMDB caches, so this adds no meaningful cost to the dynamic detail route.
  const [certification, logoUrl] = await Promise.all([
    getCertification(type, tmdbId),
    getTitleLogo(type, tmdbId),
  ]);

  return {
    id: mediaId(type, tmdbId),
    tmdbId,
    type,
    title: data.title || data.name,
    tagline: data.tagline || undefined,
    overview: data.overview || "",
    posterUrl: img(data.poster_path, "w500"),
    backdropUrl: img(data.backdrop_path, "w1280"),
    rating: data.vote_average || undefined,
    releaseDate: data.release_date || data.first_air_date || undefined,
    runtime: data.runtime || data.episode_run_time?.[0] || undefined,
    genres,
    cast,
    recommendations,
    seasons,
    nextEpisodeToAir,
    trailerKey: trailer?.key,
    trailerName: trailer?.name,
    ...(trailerVideos.length > 1 ? { trailerVideos } : {}),
    certification,
    logoUrl,
  };
});

async function liveSearch(query: string): Promise<MediaSummary[]> {
  const data = await tmdb("/search/multi", { query, include_adult: "false" }, 60 * 5);
  return liveList(data);
}

/** Type-scoped search (page-level search bars): only films, or only series. */
async function liveSearchScoped(
  query: string,
  type: "movie" | "tv"
): Promise<MediaSummary[]> {
  const data = await tmdb(`/search/${type}`, { query, include_adult: "false" }, 60 * 5);
  return liveList(data, type);
}

// ------------------------------- BROWSE ------------------------------------
//
// Discover/browse, shared by /browse, /movies and /tv-shows.
//
// Every filter here maps onto a documented TMDB discover parameter (or the
// equivalent pass over the built-in catalog). Genre names are the same ones the
// cards display, so the dropdown and the card labels can never disagree.

/**
 * Genre filter vocabulary: display name → TMDB genre id per endpoint.
 *
 * The two endpoints have different vocabularies — TV has no "Thriller" and folds
 * Action into "Action & Adventure" (10759) and Sci-Fi into "Sci-Fi & Fantasy"
 * (10765). A genre is only offered for a media type it actually exists for.
 */
const BROWSE_GENRES: { name: string; movieId?: number; tvId?: number }[] = [
  { name: "Action", movieId: 28, tvId: 10759 },
  { name: "Adventure", movieId: 12, tvId: 10759 },
  { name: "Animation", movieId: 16, tvId: 16 },
  { name: "Comedy", movieId: 35, tvId: 35 },
  { name: "Crime", movieId: 80, tvId: 80 },
  { name: "Documentary", movieId: 99, tvId: 99 },
  { name: "Drama", movieId: 18, tvId: 18 },
  { name: "Family", movieId: 10751, tvId: 10751 },
  { name: "Fantasy", movieId: 14, tvId: 10765 },
  { name: "History", movieId: 36 },
  { name: "Horror", movieId: 27 },
  { name: "Kids", tvId: 10762 },
  { name: "Mystery", movieId: 9648, tvId: 9648 },
  { name: "Reality", tvId: 10764 },
  { name: "Romance", movieId: 10749 },
  { name: "Sci-Fi", movieId: 878, tvId: 10765 },
  { name: "Thriller", movieId: 53 },
  { name: "War", movieId: 10752, tvId: 10768 },
  { name: "Western", movieId: 37, tvId: 37 },
];

const genreIdFor = (name: string | null, type: MediaType): number | undefined => {
  if (!name) return undefined;
  const entry = BROWSE_GENRES.find((g) => g.name === name);
  return type === "movie" ? entry?.movieId : entry?.tvId;
};

/** Oldest year offered in the year filter — TMDB has usable coverage from here. */
const EARLIEST_BROWSE_YEAR = 1950;

// Anime never reaches TMDB discover (its browse goes to AniList), but the
// record is total over MediaType so the anime entry is a documented stub.
// "f1" and "cricket" are live-only and likewise never reach discover.
const SORT_FIELD: Record<BrowseSort, Record<MediaType, string>> = {
  popularity: {
    movie: "popularity.desc",
    tv: "popularity.desc",
    anime: "",
    f1: "",
    cricket: "",
  },
  recent: {
    movie: "primary_release_date.desc",
    tv: "first_air_date.desc",
    anime: "",
    f1: "",
    cricket: "",
  },
  oldest: {
    movie: "primary_release_date.asc",
    tv: "first_air_date.asc",
    anime: "",
    f1: "",
    cricket: "",
  },
  rating: {
    movie: "vote_average.desc",
    tv: "vote_average.desc",
    anime: "",
    f1: "",
    cricket: "",
  },
};

export interface BrowsePage {
  items: MediaSummary[];
  page: number;
  /** 0 when nothing matched. Capped at TMDB's hard 500-page ceiling. */
  totalPages: number;
}

export interface BrowseOptions {
  /** Genre names valid for the current content type. */
  genres: string[];
  years: number[];
}

function discoverParams(
  filters: BrowseFilters,
  type: MediaType,
  today: string,
  pageNumber = filters.page
): Record<string, string> {
  const params: Record<string, string> = {
    include_adult: "false",
    sort_by: SORT_FIELD[filters.sort][type],
    page: String(pageNumber),
  };

  // Anime is Japanese animation across BOTH media types: Animation (16)
  // AND-combined with any picked genre, original language Japanese. The
  // industry toggle does not apply here — the page is already language-scoped.
  const anime = filters.type === "anime";
  const genreIds = Array.from(
    new Set(
      filters.genres
        .map((genre) => genreIdFor(genre, type))
        .filter((id): id is number => Boolean(id))
    )
  );
  if (anime) {
    params.with_genres = ["16", ...genreIds].join(",");
    params.with_original_language = "ja";
  } else {
    // Multiple picks are comma-combined, which TMDB reads as AND.
    if (genreIds.length > 0) params.with_genres = genreIds.join(",");
    // Industry toggle (header slide control): Bollywood = Indian cinema across
    // its major languages (pipe = OR in TMDB's discover), Hollywood = English
    // originals. The industry owns all language narrowing — there is no
    // Bollywood genre option in the dropdown.
    if (filters.industry === "bollywood") {
      params.with_original_language = "hi|ta|te|kn|ml|mr|bn|pa|gu";
    } else if (filters.industry === "hollywood" && filters.sort !== "recent") {
      // 7reels' Recent Releases is a global date-descending feed (its language
      // filter defaults to ALL), so the default view must not hide the newest
      // Swedish, Indonesian, etc. titles. The industry toggle still applies to
      // every other sort, and an explicit Bollywood pick still narrows Recent.
      params.with_original_language = "en";
    }
  }
  // OTT filter: TMDB watch-provider availability in that service's region.
  if (filters.provider) {
    params.with_watch_providers = String(filters.provider);
    // Pinned regional providers catalog in their own region (JioHotstar = IN).
    params.watch_region = providerRegion(filters.provider);
  }

  // Language is a browse filter in its own right — it wins over the industry
  // toggle, which is just a packaged language preset.
  if (filters.language) params.with_original_language = filters.language;

  if (filters.year) {
    if (type === "movie") params.primary_release_year = String(filters.year);
    else params.first_air_date_year = String(filters.year);
  }

  const dateField = type === "movie" ? "primary_release_date" : "first_air_date";
  const decadeEnd = filters.decade ? `${filters.decade + 9}-12-31` : undefined;
  if (filters.decade) {
    params[`${dateField}.gte`] = `${filters.decade}-01-01`;
    params[`${dateField}.lte`] = decadeEnd as string;
  }

  // Certification bands, always against the US rating vocabulary: movies use
  // G/PG/PG-13/R, series use TV-Y/TV-PG/TV-14/TV-MA. Both go through
  // `certification`, because TMDB's /discover/tv ignores `with_content_rating`
  // (verified: it returns the unfiltered catalogue). Multiple ratings are
  // pipe-separated — TMDB treats that as OR, while commas would mean AND.
  const ratingBands: string[] | null =
    filters.family || filters.ageRating === "kids"
      ? type === "movie"
        ? ["G", "PG"]
        : ["TV-Y", "TV-Y7", "TV-G", "TV-PG"]
      : filters.ageRating === "teen"
        ? type === "movie"
          ? ["PG-13"]
          : ["TV-14"]
        : filters.ageRating === "mature"
          ? type === "movie"
            ? ["R", "NC-17"]
            : ["TV-MA"]
          : null;
  if (ratingBands) {
    params.certification_country = "US";
    params.certification = ratingBands.join("|");
  }

  // Runtime bands are a movie-discover parameter; TV discover has no runtime
  // filter, so series simply ignore it (the control is disabled there).
  if (filters.duration && type === "movie") {
    const band = DURATION_OPTIONS.find((option) => option.value === filters.duration);
    if (band?.gte) params["with_runtime.gte"] = String(band.gte);
    if (band?.lte) params["with_runtime.lte"] = String(band.lte);
  }

  // Exclusions: "Hide Anime" drops the animation genre; Family Friendly also
  // keeps horror out of the results.
  const excluded: string[] = [];
  if (filters.hideAnime && !filters.genres.includes("Animation")) excluded.push("16");
  if (filters.family && type === "movie") excluded.push("27");
  if (excluded.length) params.without_genres = excluded.join(",");

  // Sort guards. Without these, "Recent Releases" surfaces announced-but-unreleased
  // entries and "Rating"/"Oldest" surface titles with a handful of votes.
  let voteFloor = 0;
  if (filters.sort === "recent") {
    params[`${dateField}.lte`] = filters.decade ? (decadeEnd as string) : today;
    // 7reels' Recent Releases floor: without it, date-desc discover surfaces
    // unreleased titles and entries with no meaningful audience yet.
    voteFloor = 20;
  }
  if (filters.sort === "rating") voteFloor = 200;
  if (filters.sort === "oldest") {
    voteFloor = 50;
    if (!filters.decade) {
      params[`${dateField}.gte`] = `${EARLIEST_BROWSE_YEAR}-01-01`;
    }
  }

  // The two curated shelves.
  if (filters.select) voteFloor = Math.max(voteFloor, 1000);
  if (filters.award) voteFloor = Math.max(voteFloor, 5000);
  if (voteFloor > 0) params["vote_count.gte"] = String(voteFloor);

  // Reelhouse Select: the curated shelf (7.5+ with a real audience).
  // Award Winner: TMDB exposes no award field, so the shelf is the honest
  // award-calibre proxy — 8.0+ with a large audience behind it.
  let ratingFloor = 0;
  if (filters.select) ratingFloor = 7.5;
  if (filters.award) ratingFloor = Math.max(ratingFloor, 8);
  if (ratingFloor > 0) params["vote_average.gte"] = String(ratingFloor);

  return params;
}

/** Interleave two lists, preserving each one's own ordering. */
function interleave<T>(a: T[], b: T[]): T[] {
  const out: T[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i]) out.push(a[i]);
    if (b[i]) out.push(b[i]);
  }
  return out;
}

/** TMDB page numbers fetched for one browse view. Anime stays one page. */
function requestedPages(filters: BrowseFilters): number[] {
  const perView = filters.type === "anime" ? 1 : BROWSE_PAGES_PER_VIEW;
  return Array.from({ length: perView }, (_, i) => filters.page + i).filter(
    (page) => page >= 1 && page <= 500
  );
}

async function liveBrowse(filters: BrowseFilters): Promise<BrowsePage | null> {
  const today = new Date().toISOString().slice(0, 10);
  const wanted: MediaType[] =
    filters.type === "all" || filters.type === "anime" ? ["movie", "tv"] : [filters.type];

  // A genre that does not exist for a type simply drops that type from the query
  // rather than returning that type unfiltered.
  const targets = wanted.filter((type) =>
    filters.genres.every((genre) => genreIdFor(genre, type))
  );
  if (targets.length === 0) return { items: [], page: filters.page, totalPages: 0 };

  // 7reels loads eight TMDB pages per browse view, then interleaves/dedupes
  // them into one grid. Fetch each page in parallel and keep TMDB's order.
  const pages = requestedPages(filters);
  const groups = await Promise.all(
    targets.map(async (type) => ({
      type,
      responses: await Promise.all(
        pages.map((pageNumber) =>
          tmdb(
            `/discover/${type}`,
            discoverParams(filters, type, today, pageNumber),
            60 * 30
          )
        )
      ),
    }))
  );
  const responses = groups.flatMap((group) => group.responses);
  if (responses.every((r) => r === null)) return null;

  const lists = groups.map(({ type, responses: pageResponses }) => {
    const seen = new Set<string>();
    return pageResponses
      .flatMap((data) => (data ? liveList(data, type) : []))
      .filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      });
  });
  const totalPages = Math.min(
    500,
    Math.max(...responses.map((r: any) => r?.total_pages ?? 0), 0)
  );

  // "All" mixes both catalogs. For rating/date sorts the merged list can be
  // re-sorted honestly (both fields are on every summary); popularity has no
  // per-item value in our model, so the two lists interleave and each keeps
  // TMDB's own popularity ordering.
  let items = lists.length === 1 ? lists[0] : interleave(lists[0], lists[1] ?? []);
  if (lists.length > 1) items = sortByBrowse(items, filters.sort);

  return { items: items.map(compactForCard), page: filters.page, totalPages };
}

/** Re-sort an already-fetched list. Both fields exist on every summary. */
function sortByBrowse<T extends { rating?: number; releaseDate?: string }>(
  items: T[],
  sort: BrowseSort
): T[] {
  const list = [...items];
  if (sort === "rating") return list.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  if (sort === "recent")
    return list.sort((a, b) => (b.releaseDate ?? "").localeCompare(a.releaseDate ?? ""));
  if (sort === "oldest")
    return list.sort((a, b) => (a.releaseDate ?? "").localeCompare(b.releaseDate ?? ""));
  return list; // popularity — keep source order
}

const MOCK_PAGE_SIZE = 20;

const mockYear = (m: Media): number | null => {
  const year = Number(m.releaseDate?.slice(0, 4));
  return Number.isInteger(year) ? year : null;
};

function mockBrowse(filters: BrowseFilters): BrowsePage {
  const matched = MOCK_MEDIA.filter((m) => {
    if (filters.type === "anime" && !m.genres.includes("Animation")) return false;
    else if (filters.type !== "all" && filters.type !== "anime" && m.type !== filters.type)
      return false;
    if (
      filters.genres.length > 0 &&
      !filters.genres.every((genre) => m.genres.includes(genre))
    ) {
      return false;
    }
    if (filters.year && mockYear(m) !== filters.year) return false;
    if (filters.decade) {
      const year = mockYear(m);
      if (year === null || year < filters.decade || year > filters.decade + 9) {
        return false;
      }
    }
    if (filters.hideAnime && m.genres.includes("Animation")) return false;
    if (filters.select && (m.rating ?? 0) < 7.5) return false;
    if (filters.award && (m.rating ?? 0) < 8) return false;
    if (
      (filters.family || filters.ageRating === "kids") &&
      hasGenre(m, ["Horror", "Thriller", "Crime"])
    ) {
      return false;
    }
    if (filters.duration && m.runtime) {
      const band = DURATION_OPTIONS.find((option) => option.value === filters.duration);
      if (band?.gte && m.runtime < band.gte) return false;
      if (band?.lte && m.runtime > band.lte) return false;
    }
    return true;
  });

  // The catalog carries no popularity score, so "Popularity" keeps its curated
  // order rather than inventing a ranking.
  const sorted = sortByBrowse(matched, filters.sort);

  const totalPages = Math.ceil(sorted.length / MOCK_PAGE_SIZE);
  return {
    items: requestedPages(filters)
      .flatMap((page) => {
        const start = (page - 1) * MOCK_PAGE_SIZE;
        return sorted.slice(start, start + MOCK_PAGE_SIZE);
      })
      .map(toSummary),
    page: filters.page,
    totalPages,
  };
}

// ------------------------------- PUBLIC API --------------------------------

export function isLiveMetadata(): boolean {
  return USE_LIVE;
}

/** Idle-state seed for the search overlay: today's trending titles. */
export async function getTrendingSeed(): Promise<MediaSummary[]> {
  if (USE_LIVE) {
    const data = await tmdb("/trending/all/day", {}, 60 * 30);
    const list = liveList(data).slice(0, 8);
    if (list.length) return list;
  }
  const mock = mockHomeRows().find((r) => r.key === "trending");
  return (mock?.items ?? []).slice(0, 8);
}

// ------------------------- curated "My Feed" pools --------------------------
// Pool definitions live in feed-pools.ts (pure data, shared with the client
// row); this side only knows how to fetch one pool.
import type { FeedPool } from "@/lib/feed-pools";
export type { FeedPool } from "@/lib/feed-pools";
export { FEED_POOLS } from "@/lib/feed-pools";

/**
 * One curated all-time pool. Vote floors keep `vote_average.desc` from
 * surfacing unrated titles; TV floors sit lower because reality/documentary
 * series legitimately carry fewer votes than movies.
 */
export async function fetchFeedPool(pool: FeedPool): Promise<MediaSummary[]> {
  if (!USE_LIVE) return [];
  const path = pool.kind === "movie" ? "/discover/movie" : "/discover/tv";
  const params: Record<string, string> = {
    sort_by: "vote_average.desc",
    include_adult: "false",
    "vote_count.gte": pool.kind === "movie" ? "1500" : "300",
  };
  if (pool.genreId && pool.id !== "korean-tv") {
    params.with_genres = String(pool.genreId);
  }
  if (pool.id === "korean-tv") {
    params.with_original_language = "ko";
  }
  const data = await tmdb(path, params, 60 * 60 * 12);
  return liveList(data, pool.kind).slice(0, 24).map(compactForCard);
}

/**
 * Official title-logo artwork (the movie/series' own logotype, like the
 * reference hero). Prefers wide English logos, then language-free ones, then
 * anything TMDB ranks highly — text fallback covers the rest.
 */
async function getTitleLogo(
  type: MediaType,
  tmdbId: number
): Promise<string | undefined> {
  const path = type === "movie" ? `/movie/${tmdbId}/images` : `/tv/${tmdbId}/images`;
  const data = await tmdb<{ logos?: any[] }>(
    path,
    { include_image_language: "en,null" },
    60 * 60 * 24 * 7
  );
  const logos = (data?.logos ?? []).filter((l) => l.file_path);
  if (!logos.length) return undefined;
  const rank = (l: any) =>
    (l.iso_639_1 === "en" ? 4 : l.iso_639_1 ? 1 : 2) +
    ((l.width ?? 0) > (l.height ?? 1) ? 2 : 0) +
    Math.min((l.vote_average ?? 0) / 10, 0.9);
  logos.sort((a, b) => rank(b) - rank(a));
  return img(logos[0].file_path, "w500") ?? undefined;
}

/** US content rating for one title (hero meta chip; reference pattern). */
async function getCertification(
  type: MediaType,
  tmdbId: number
): Promise<string | undefined> {
  if (type === "movie") {
    const data = await tmdb<{ results?: any[] }>(
      `/movie/${tmdbId}/release_dates`,
      {},
      60 * 60 * 24
    );
    const us = data?.results?.find((r: any) => r.iso_3166_1 === "US");
    const cert = us?.release_dates?.find((r: any) => r.certification)?.certification;
    return cert || undefined;
  }
  const data = await tmdb<{ results?: any[] }>(
    `/tv/${tmdbId}/content_ratings`,
    {},
    60 * 60 * 24
  );
  const us = data?.results?.find((r) => r.iso_3166_1 === "US");
  return us?.rating || undefined;
}

/**
 * Languages TMDB reports for films produced in India.
 *
 * The home hero skips them: it is the international rotation, while the India
 * shelves below it (Top Movies in India, Bollywood) already feature that
 * cinema. Scoped to the hero on purpose — rows, browse and search are
 * untouched.
 */
const INDIAN_LANGUAGES = new Set(["hi", "ta", "te", "kn", "ml", "mr", "bn", "pa", "gu"]);

/** Hero slides without the two per-title artwork calls. */
export async function getHeroBase(): Promise<MediaSummary[]> {
  if (USE_LIVE) {
    const today = todayISO();
    const trending = await tmdb(
      "/trending/movie/week",
      { language: "en-US", include_adult: "false" },
      60 * 15
    );

    // Five released trending films, matching the reference hero's five-slide
    // rotation. The rule is deliberately the reference's own: released (release
    // date on or before today), a poster exists, and TMDB's order is kept —
    // first five wins. A backdrop is NOT part of it; the hero falls back to the
    // poster for those slides (Hero.tsx), so a title cannot drop out of the
    // rotation just because TMDB has no landscape art for it. Indian releases
    // are skipped (see INDIAN_LANGUAGES), and the next eligible title takes
    // their place, so the hero still has five slides.
    const picks = liveList(trending, "movie")
      .filter(
        (m) =>
          m.posterUrl &&
          m.releaseDate &&
          m.releaseDate <= today &&
          !INDIAN_LANGUAGES.has(m.originalLanguage ?? "")
      )
      .slice(0, 5);
    if (picks.length >= 3) return picks;
  }
  return mockHero();
}

/** Certification + title logo for one hero slide (its own Worker invocation). */
export async function getHeroArt(
  type: MediaType,
  tmdbId: number
): Promise<{ certification: string | null; logoUrl: string | null }> {
  if (!USE_LIVE) return { certification: null, logoUrl: null };
  const [certification, logoUrl] = await Promise.all([
    getCertification(type, tmdbId),
    getTitleLogo(type, tmdbId),
  ]);
  return { certification: certification ?? null, logoUrl: logoUrl ?? null };
}

export async function getHeroItems(): Promise<MediaSummary[]> {
  const base = await getHeroBase();
  if (!USE_LIVE) return base;
  return Promise.all(
    base.map(async (item) => ({
      ...item,
      certification: await getCertification(item.type, item.tmdbId),
      logoUrl: await getTitleLogo(item.type, item.tmdbId),
    }))
  );
}

/**
 * Official title-logo artwork for an AniList anime (AniList carries no
 * logos): search TMDB by title — year-scoped first, then loose — and take
 * the best hit's logo. Best-effort by design; wrong or absent matches fall
 * back to the styled text title in the hero.
 */
/** Title search core shared by the root match and per-season chain matches. */
async function matchTmdbTitle(
  title: string,
  year: number | undefined,
  kind: "tv" | "movie",
  withLogo: boolean
): Promise<{ tmdbId?: number; logoUrl?: string } | null> {
  const yearKey = kind === "tv" ? "first_air_date_year" : "primary_release_year";
  const attempts: Record<string, string>[] = [];
  if (year) attempts.push({ query: title, [yearKey]: String(year), include_adult: "false" });
  attempts.push({ query: title, include_adult: "false" });
  for (const params of attempts) {
    const data = await tmdb<{ results?: any[] }>(`/search/${kind}`, params, 60 * 60);
    const hit = data?.results?.[0];
    if (!hit) continue;
    if (!withLogo) return { tmdbId: hit.id as number };
    const logoUrl = await getTitleLogo(kind, hit.id);
    return { tmdbId: hit.id as number, ...(logoUrl ? { logoUrl } : {}) };
  }
  return null;
}

async function anilistTmdbMatch(
  media: Media
): Promise<{ tmdbId?: number; logoUrl?: string } | null> {
  // Series anime matches TMDB's tv side; MOVIE-format anime the movie side —
  // mirroring how TMDB catalogs each. Year-scoped search first, then loose.
  const kind: "tv" | "movie" =
    media.seasons && media.seasons.length > 0 ? "tv" : "movie";
  const year = media.releaseDate ? Number(media.releaseDate.slice(0, 4)) : undefined;
  return matchTmdbTitle(media.title, year, kind, true);
}

/**
 * Ids to warm for a detail route's `generateStaticParams`.
 *
 * `generateStaticParams` is what makes a dynamic segment an ISR route at all:
 * without it Next renders /movie/[id] on every request and the segment's
 * `revalidate` export is ignored — which is why these pages answered
 * `Cache-Control: private, no-store` and `x-vercel-cache: MISS` on every hit.
 * Returning a short list prerenders the most-watched titles at build; every
 * other id is generated on demand and cached at the edge afterwards.
 *
 * Build-safe: an unreachable TMDB (or a build without a key) yields an empty
 * list, which still leaves the route in on-demand ISR mode.
 */
export async function getPopularDetailIds(
  type: "movie" | "tv",
  limit = 10
): Promise<number[]> {
  if (!USE_LIVE) return [];
  try {
    const data = await tmdb<{ results?: any[] }>(
      `/trending/${type}/week`,
      { language: "en-US", include_adult: "false" },
      60 * 60
    );
    return (data?.results ?? [])
      .filter((r: any) => r.media_type !== "person" && r.id)
      .map((r: any) => r.id as number)
      .slice(0, limit);
  } catch {
    return [];
  }
}

export async function getMediaDetail(
  type: MediaType,
  tmdbId: number
): Promise<Media | null> {
  // A restricted title has no detail payload, regardless of the caller. The
  // Worker refuses its page/API first; this keeps a direct server-side call
  // from resolving metadata behind that gate.
  if (isRestrictedMedia(type, tmdbId)) return null;

  // Anime is AniList-backed: the id IS an AniList id and the payload (single
  // "Episodes" season of numbered stubs, AniList recommendations) comes from
  // the GraphQL API. No TMDB fallback exists for anime ids. The one TMDB
  // enrichment is the official title-logo artwork (AniList has none): a
  // best-effort title+year match — a miss simply keeps the text title.
  if (type === "anime") {
    const anime = await anilistDetail(tmdbId);
    if (!anime) return null;
    const match = await anilistTmdbMatch(anime);
    // Franchise chain seasons carry their own AniList ids; resolve each
    // entry's TMDB twin so per-season playback can address {tmdbId} anime
    // providers with the right show (logo art is a root-only concern).
    const seasons = (anime.seasons ?? []).map((s) => ({ ...s }));
    for (const s of seasons) {
      if (s.anilistId == null) continue;
      if (s.anilistId === tmdbId) {
        if (match?.tmdbId) s.resolvedTmdbId = match.tmdbId;
        continue;
      }
      const sMatch = await matchTmdbTitle(s.name, undefined, "tv", false);
      if (sMatch?.tmdbId) s.resolvedTmdbId = sMatch.tmdbId;
    }
    return {
      ...anime,
      ...(seasons.length ? { seasons } : {}),
      ...(match?.logoUrl ? { logoUrl: match.logoUrl } : {}),
      ...(match?.tmdbId ? { resolvedTmdbId: match.tmdbId } : {}),
    };
  }
  if (USE_LIVE) {
    const detail = await liveDetail(type, tmdbId);
    if (detail) return detail;
  }
  const local = MOCK_MEDIA.find((m) => m.type === type && m.tmdbId === tmdbId);
  if (!local) return null;
  return { ...local, recommendations: mockRecommendations(local) };
}

/**
 * Season metadata for one series — numbers, names and counts only.
 *
 * Continue Watching needs this to roll a finished finale into the next season.
 * Deliberately lighter than getMediaDetail: that payload also fetches credits,
 * recommendations, videos, certification and logo artwork, which a card list
 * has no use for.
 */
export async function getSeriesSeasons(tmdbId: number): Promise<Season[]> {
  if (USE_LIVE) {
    const data = await tmdb(`/tv/${tmdbId}`, {}, 60 * 60 * 24);
    if (Array.isArray(data?.seasons)) {
      return data.seasons
        .filter((s: any) => s.season_number > 0)
        .map((s: any) => ({
          seasonNumber: s.season_number as number,
          name: (s.name as string) ?? `Season ${s.season_number}`,
          episodeCount: (s.episode_count as number) ?? 0,
        }));
    }
  }
  const local = MOCK_MEDIA.find((m) => m.type === "tv" && m.tmdbId === tmdbId);
  return (local?.seasons ?? []).map(({ episodes: _episodes, ...season }) => season);
}

/**
 * Season metadata for one AniList anime, including its inline episode stubs.
 * Continue Watching only needs coordinates; the TMDB logo/chain enrichment in
 * getMediaDetail would add several network calls per card.
 */
export async function getAnimeSeasons(anilistId: number): Promise<Season[]> {
  const anime = await anilistDetail(anilistId);
  return anime?.seasons ?? [];
}

/** Episodes of ONE season — the lazy half of the season model above. */
export async function getSeasonEpisodes(
  tmdbId: number,
  seasonNumber: number
): Promise<Episode[]> {
  if (USE_LIVE) {
    const sd = await tmdb(`/tv/${tmdbId}/season/${seasonNumber}`, {}, 60 * 60 * 24);
    if (sd?.episodes) {
      return (sd.episodes as any[]).map(mapEpisode);
    }
  }
  // Bundled-catalog fallback (offline mode inlines episodes per season).
  const local = MOCK_MEDIA.find(
    (m) => m.type === "tv" && m.tmdbId === tmdbId
  );
  return local?.seasons?.find((s) => s.seasonNumber === seasonNumber)?.episodes ?? [];
}

function mapEpisode(e: any): Episode {
  return {
    id: `s${e.season_number}e${e.episode_number}`,
    seasonNumber: e.season_number,
    episodeNumber: e.episode_number,
    title: e.name,
    overview: e.overview,
    runtime: e.runtime,
    stillUrl: img(e.still_path, "w300"),
    rating: e.vote_average || undefined,
    airDate: e.air_date,
  };
}

export async function searchMedia(
  query: string,
  opts?: { type?: MediaType; anilistTmdbId?: number | null }
): Promise<MediaSummary[]> {
  if (!query.trim()) return [];
  // Anime-section search: AniList titles (the anime catalog), AniList only —
  // a failed AniList call must not leak TMDB movie/series results onto the
  // anime page. When the title has a resolved TMDB match, its TMDB entry is
  // dropped so the section's own detail page isn't offered as a duplicate.
  if (opts?.type === "anime") {
    const anime = await anilistSearch(query, 20);
    const filtered = opts.anilistTmdbId
      ? anime.filter((a) => a.tmdbId !== opts.anilistTmdbId)
      : anime;
    return filtered.length ? filtered : anime;
  }
  if (USE_LIVE) {
    if (opts?.type === "movie" || opts?.type === "tv") {
      return liveSearchScoped(query, opts.type);
    }
    return liveSearch(query);
  }
  return mockSearch(query).filter((r) => !opts?.type || r.type === opts.type);
}

// ------------------------------- TRAILERS ----------------------------------
// A Moctale-style spaces/videos feed: one page of titles that actually have a
// playable official YouTube trailer. TMDB has no bulk videos endpoint, so the
// page's list endpoint gives the candidate pool and each candidate's /videos
// call supplies the real trailer key (all cached by the Data Cache).

type TrailerCandidate = Omit<
  TrailerFeedItem,
  "youtubeKey" | "trailerName" | "official" | "publishedAt" | "detailHref"
>;

function trailerCandidate(
  raw: any,
  kind: TrailerKind
): TrailerCandidate | null {
  const tmdbId = Number(raw?.id);
  const title = raw?.title || raw?.name;
  if (!tmdbId || !title) return null;

  const type: "movie" | "tv" =
    kind === "movie" || kind === "tv"
      ? kind
      : raw.media_type === "tv" || (raw.name && !raw.title)
        ? "tv"
        : "movie";
  const releaseDate = raw.release_date || raw.first_air_date || "";
  const genres: string[] = Array.isArray(raw.genre_ids)
    ? Array.from(
        new Set(
          raw.genre_ids
            .map((genreId: number) => TMDB_GENRES[genreId])
            .filter(Boolean)
        )
      )
    : [];

  return {
    id: mediaId(type, tmdbId),
    tmdbId,
    type,
    title,
    overview: raw.overview || undefined,
    year: releaseDate.slice(0, 4) || undefined,
    rating: raw.vote_average || undefined,
    genres: genres.slice(0, 3),
  };
}

/**
 * One page of the trailer feed for /trailers.
 *
 * With no TMDB key (or an unreachable TMDB), the verified fallback keeps the
 * page populated. The fallback carries no detail route because those ids are
 * live-TMDB entries and the bundled mock catalog doesn't contain them.
 */
export async function getTrailerFeed(
  kind: TrailerKind,
  page = 1
): Promise<TrailerFeed> {
  const safePage = Math.min(500, Math.max(1, Math.floor(page)));
  if (!USE_LIVE) return fallbackTrailerFeed(kind, safePage);

  // Moctale's video feed is not a single TMDB list. It surfaces the newest
  // full official trailer across upcoming films, current films and today's
  // trending titles. Combine those sources, dedupe, then sort by the YouTube
  // video's real published timestamp. This is what lets a trailer that dropped
  // yesterday lead the feed even when TMDB's weekly trending endpoint is still
  // catching up.
  const paths =
    kind === "movie"
      ? ["/movie/upcoming", "/movie/now_playing", "/trending/movie/day"]
      : kind === "tv"
        ? ["/tv/on_the_air", "/trending/tv/day"]
        : ["/trending/all/day", "/movie/upcoming", "/tv/on_the_air"];

  const pages = await Promise.all(
    paths.map((path) =>
      tmdb<{ results?: any[]; total_pages?: number }>(
        path,
        { language: "en-US", include_adult: "false", page: String(safePage) },
        60 * 30
      )
    )
  );
  const successful = pages.filter(
    (data): data is { results?: any[]; total_pages?: number } => Boolean(data)
  );

  if (successful.length === 0) return fallbackTrailerFeed(kind, safePage);

  const totalPages = Math.min(
    500,
    Math.max(1, ...successful.map((data) => data.total_pages ?? 1))
  );
  const seen = new Set<string>();
  const candidates = successful
    .flatMap((data) => data.results ?? [])
    .filter((raw) => raw?.media_type !== "person")
    .map((raw) => trailerCandidate(raw, kind))
    .filter((candidate): candidate is TrailerCandidate => candidate !== null)
    .filter((candidate) => {
      const key = `${candidate.type}-${candidate.tmdbId}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    // Every title can carry a dozen teaser/promo uploads, so a wider pool is
    // needed to still fill a page once only full trailers survive the filter.
    // 36 keeps the /videos fan-out bounded while covering a day of drops.
    .slice(0, 36);

  const enriched = await Promise.all(
    candidates.map(async (candidate): Promise<TrailerFeedItem | null> => {
      const videos = await tmdb<{ results?: any[] }>(
        `/${candidate.type}/${candidate.tmdbId}/videos`,
        { language: "en-US" },
        60 * 60 * 12
      );
      // Only a full studio trailer qualifies — teasers, clips, featurettes and
      // quote-captioned Shorts are dropped so the title is omitted entirely.
      const video = pickFullTrailerVideo(videos?.results ?? []);
      if (!video) return null;

      return {
        ...candidate,
        youtubeKey: video.key as string,
        trailerName: (video.name as string) || "Official Trailer",
        official: true,
        ...(video.published_at
          ? { publishedAt: video.published_at as string }
          : {}),
        detailHref: `/${candidate.type}/${candidate.tmdbId}`,
      };
    })
  );
  const items = sortTrailersNewest(
    enriched.filter((item): item is TrailerFeedItem => item !== null)
  ).slice(0, TRAILERS_PER_PAGE);

  // Keep the first page useful when TMDB's current list has no playable
  // trailers at all. Later pages stay honest: an empty page is a real result.
  if (items.length === 0 && safePage === 1) {
    return fallbackTrailerFeed(kind, 1);
  }

  return { items, page: safePage, totalPages, kind };
}

/** One page of browse results for the given filters. */
export async function getBrowseResults(filters: BrowseFilters): Promise<BrowsePage> {
  // Anime browse is AniList-native (ids are AniList ids). The TMDB discover
  // path below stays as a fallback if AniList is unreachable, then the
  // bundled catalog as the last resort.
  if (filters.type === "anime") {
    const anime = await anilistBrowse(filters);
    if (anime) return anime;
  }
  if (USE_LIVE) {
    const page = await liveBrowse(filters);
    // null means every TMDB request failed — fall back to the local catalog
    // rather than showing an empty grid.
    if (page) return page;
  }
  return mockBrowse(filters);
}

/**
 * Filter options that the current metadata source can actually satisfy.
 *
 * Live: the TMDB genres that exist for this content type, and every year TMDB has
 * usable coverage for. Local catalog: only the genres and years present in it —
 * so the dropdowns never offer a combination that must come back empty.
 */
export function getBrowseOptions(type: BrowseType): BrowseOptions {
  if (USE_LIVE) {
    const genres =
      type === "anime"
        ? // AniList-backed page — AniList's own genre vocabulary.
          [...ANILIST_GENRES]
        : BROWSE_GENRES.filter(
            (g) =>
              type === "all"
                ? g.movieId || g.tvId
                : type === "movie"
                  ? g.movieId
                  : g.tvId
          ).map((g) => g.name);
    const latest = new Date().getFullYear();
    const years: number[] = [];
    for (let y = latest; y >= EARLIEST_BROWSE_YEAR; y--) years.push(y);
    return { genres, years };
  }

  const pool = MOCK_MEDIA.filter((m) => type === "all" || m.type === type);
  const genres = Array.from(new Set(pool.flatMap((m) => m.genres))).sort();
  const years = Array.from(
    new Set(pool.map(mockYear).filter((y): y is number => y !== null))
  ).sort((a, b) => b - a);
  return { genres, years };
}
