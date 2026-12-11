// ---------------------------------------------------------------------------
// Home rows are served from one cache entry each on Cloudflare Workers.
//
// A single /api/home that composed every row cost 31–64 ms of CPU on a cache
// miss, well over the Free plan's 10 ms limit, so rows stay separate. The SPA
// reads them through /api/home/rows/all (a cache-only aggregate) and fetches
// only the gaps individually. The row list is therefore part of the API
// contract: the manifest below fixes the order, titles and key revisions, and
// both the Worker and the SPA read it.
// ---------------------------------------------------------------------------

export const HOME_ROW_KEYS = [
  "trending",
  "top10",
  "topIndia",
  "bollywood",
  "doomsday",
  "anime",
  "new",
  "acclaimed",
  "editors",
  "scifi",
  "action",
  "feelgood",
] as const;

export type HomeRowKey = (typeof HOME_ROW_KEYS)[number];

export const HOME_ROW_TITLES: Record<HomeRowKey, string> = {
  trending: "Trending Now",
  top10: "Top 10 Today",
  topIndia: "Top Movies in India",
  bollywood: "Bollywood",
  doomsday: "Prepare for Doomsday",
  anime: "Anime",
  new: "New & Popular",
  acclaimed: "Critically Acclaimed",
  editors: "Editor's Choices",
  scifi: "Sci-Fi & Fantasy",
  action: "Action & Adventure",
  feelgood: "Comedy & Feel-Good",
};

/**
 * Rows whose content changed while the API key stayed the same. The revision
 * is part of the path the client and the Worker both use, so a bump writes a
 * new cache entry instead of hiding the change behind an old one.
 */
const HOME_ROW_REVISIONS: Partial<Record<HomeRowKey, number>> = {
  doomsday: 2,
};

/** Canonical API path for one row, including its revision. */
export function homeRowPath(key: HomeRowKey): string {
  const revision = HOME_ROW_REVISIONS[key];
  return revision ? `/api/home/rows/${key}?rev=${revision}` : `/api/home/rows/${key}`;
}

export function isHomeRowKey(value: string): value is HomeRowKey {
  return (HOME_ROW_KEYS as readonly string[]).includes(value);
}
