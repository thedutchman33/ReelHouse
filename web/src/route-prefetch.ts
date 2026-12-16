// ---------------------------------------------------------------------------
// Route prefetch.
//
// Warms both halves of a destination before the viewer clicks:
//   1. the JavaScript chunk through the same loader App.tsx lazy-imports;
//   2. the JSON the page will request on mount (the session cache dedupes).
//
// The old router.prefetch only appended <link rel="prefetch" as="fetch">,
// which downloaded the SPA HTML shell instead of the chunk or data.
// ---------------------------------------------------------------------------
import {
  browseApiPath,
  parseBrowseFilters,
  searchParamsToRecord,
} from "@/lib/browse";
import { prefetchApi } from "./lib/api";
import { loaderForMatch } from "./route-loaders";
import { matchRoute, type RouteMatch } from "./routes";

function browsePaths(
  url: URL,
  pinnedType?: "movie" | "tv" | "anime"
): string[] {
  const filters = parseBrowseFilters(
    searchParamsToRecord(url.searchParams),
    pinnedType
  );
  // /api/ott feeds the provider filter; both pages share the one cached list.
  return [browseApiPath(filters), "/api/ott"];
}

function apiPathsFor(match: RouteMatch | null, url: URL): string[] {
  switch (match?.name) {
    case "home":
      return ["/api/home", "/api/home/rows/all"];
    case "movies":
      return browsePaths(url, "movie");
    case "tv-shows":
      return browsePaths(url, "tv");
    case "anime":
      return browsePaths(url, "anime");
    case "browse":
      return browsePaths(url);
    case "detail": {
      const { type, id } = match.params;
      return [
        `/api/media/${type}/${id}`,
        `/api/moctale/snapshot?type=${type}&id=${id}`,
      ];
    }
    case "watch": {
      const { type, id } = match.params;
      const season = url.searchParams.get("s") ?? "";
      const episode = url.searchParams.get("e") ?? "";
      return [
        `/api/media/${type}/${id}`,
        `/api/watch-plan?type=${type}&id=${id}&s=${season}&e=${episode}`,
      ];
    }
    case "games":
      return ["/api/games"];
    case "trailers": {
      const kind = url.searchParams.get("type") ?? "all";
      const page = url.searchParams.get("page") ?? "1";
      return [
        `/api/trailers?type=${encodeURIComponent(kind)}&page=${encodeURIComponent(page)}`,
      ];
    }
    case "ott":
      if (match.params.id) {
        const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
        const q = (url.searchParams.get("q") ?? "").trim();
        return [
          `/api/ott/${encodeURIComponent(match.params.id)}?page=${page}&q=${encodeURIComponent(q)}`,
        ];
      }
      return ["/api/ott"];
    default:
      return [];
  }
}

export function prefetchRoute(href: string): void {
  if (typeof window === "undefined") return;
  let url: URL;
  try {
    url = new URL(href, window.location.origin);
  } catch {
    return;
  }
  if (url.origin !== window.location.origin) return;

  const match = matchRoute(url.pathname);
  const loader = loaderForMatch(match);
  if (loader) {
    void loader().catch(() => {
      // Prefetch is best-effort; navigation will retry and surface errors.
    });
  }
  for (const path of apiPathsFor(match, url)) prefetchApi(path);
}
