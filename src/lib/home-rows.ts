// ---------------------------------------------------------------------------
// Home rows are fetched one at a time on Cloudflare Workers.
//
// A single /api/home that composed every row cost 31–64 ms of CPU on a cache
// miss, well over the Free plan's 10 ms limit. The row list is therefore part
// of the API contract: the manifest below fixes the order and titles, and both
// the Worker and the SPA read it.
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

export function isHomeRowKey(value: string): value is HomeRowKey {
  return (HOME_ROW_KEYS as readonly string[]).includes(value);
}
