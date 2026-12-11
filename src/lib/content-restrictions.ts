import "server-only";

// ---------------------------------------------------------------------------
// Restricted-content registry.
//
// One place to record a title that must not be served, plus the small gate the
// Worker and the data layer use to enforce it. Adding a take-down is a one-line
// entry here; nothing in the UI or in a route handler needs to grow an `if`.
//
// The registry is server-only on purpose: `reason` and `reportId` are internal
// complaint details and must never be serialised into a response or shipped to
// the browser. A blocked request gets a generic 410 with no explanation.
//
// Enforcement points:
//   * worker/index.ts — before API routing, rate limiting and the static-asset
//     fallback, so neither the SPA document nor a title-specific API runs.
//   * src/lib/tmdb.ts#getMediaDetail — no metadata for a restricted title.
//   * src/lib/providers.ts#getPlaybackServers — no provider plan or playback
//     links for a restricted title.
// ---------------------------------------------------------------------------

/** Internal complaint category. Never sent to clients. */
export type RestrictionReason = "DMCA";

export interface RestrictionEntry {
  status: "restricted";
  reason: RestrictionReason;
  reportId: string;
}

/**
 * Keyed by `<media type>:<TMDB id>`.
 *
 * 1286656 — reported URL /movie/1286656, report 14397248f2a1fe98.
 */
const RESTRICTED_MEDIA: Readonly<Record<string, RestrictionEntry>> = {
  "movie:1286656": {
    status: "restricted",
    reason: "DMCA",
    reportId: "14397248f2a1fe98",
  },
};

const NUMERIC_ID = /^[0-9]+$/;

/** Canonical id text so `01286656`, `1286656.0` and `1286656` agree. */
function normalizeId(id: string | number): string {
  const raw = String(id).trim();
  if (!NUMERIC_ID.test(raw)) return raw;
  return String(Number(raw));
}

/** The restriction for one title, or null when it is not restricted. */
export function restrictionForMedia(
  type: string | null | undefined,
  id: string | number | null | undefined
): RestrictionEntry | null {
  if (!type || id === null || id === undefined) return null;
  return RESTRICTED_MEDIA[`${type}:${normalizeId(id)}`] ?? null;
}

/** True when this title must not be served. */
export function isRestrictedMedia(
  type: string | null | undefined,
  id: string | number | null | undefined
): boolean {
  return restrictionForMedia(type, id) !== null;
}

/**
 * Client routes that render one title. Matches the exact path, with or without
 * a trailing slash; query strings are not part of `pathname`, so they are
 * ignored by construction.
 */
const PAGE_ROUTES: readonly RegExp[] = [
  /^\/(movie|tv|anime)\/([^/]+)\/?$/,
  /^\/watch\/(movie|tv|anime)\/([^/]+)\/?$/,
];

/** Title-specific API endpoints that address a title through ?type=&id=. */
const QUERY_ADDRESSED_API = new Set([
  "/api/watch-plan",
  "/api/playback",
  "/api/moctale/snapshot",
]);

/** The restriction for a page path, or null. */
export function restrictionForPath(pathname: string): RestrictionEntry | null {
  for (const route of PAGE_ROUTES) {
    const match = route.exec(pathname);
    if (match) return restrictionForMedia(match[1], match[2]);
  }
  return null;
}

/** The restriction for a title-specific API request, or null. */
export function restrictionForApi(url: URL): RestrictionEntry | null {
  const pathname = url.pathname.replace(/\/+$/, "");

  const media = /^\/api\/media\/(movie|tv|anime)\/([^/]+)$/.exec(pathname);
  if (media) return restrictionForMedia(media[1], media[2]);

  if (QUERY_ADDRESSED_API.has(pathname)) {
    return restrictionForMedia(
      url.searchParams.get("type"),
      url.searchParams.get("id")
    );
  }

  return null;
}

/**
 * A generic 410 for a restricted page. Deliberately says nothing about the
 * title, the complaint or the registry.
 */
function pageGone(): Response {
  return new Response("This title is no longer available.\n", {
    status: 410,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

/** A generic 410 for a restricted API request, with no title data. */
function apiGone(): Response {
  return new Response(JSON.stringify({ error: "gone" }), {
    status: 410,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

/**
 * The response for a restricted request, or null when the request is allowed.
 *
 * Matching uses only the pathname (plus the type/id query for the three
 * title-addressed APIs), so `/movie/1286656?test=1` is blocked exactly like
 * `/movie/1286656`.
 */
export function restrictedContentResponse(url: URL): Response | null {
  const isApi = url.pathname === "/api" || url.pathname.startsWith("/api/");
  const restricted = isApi
    ? restrictionForApi(url) !== null
    : restrictionForPath(url.pathname) !== null;
  if (!restricted) return null;
  return isApi ? apiGone() : pageGone();
}
