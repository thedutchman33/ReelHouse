// ---------------------------------------------------------------------------
// The app's URL surface, in one table.
//
// These paths are the public contract: they are what the navbar links to, what
// bookmarks hold, and what the live site already serves today. The Cloudflare
// build must answer every one of them with the same page.
//
// Patterns use `:name` for a segment. Order matters: the first match wins, so
// static paths are listed before dynamic ones that could swallow them.
// ---------------------------------------------------------------------------

export type RouteMatch =
  | { name: "home" }
  | { name: "movies" }
  | { name: "tv-shows" }
  | { name: "anime" }
  | { name: "detail"; params: { type: string; id: string } }
  | { name: "watch"; params: { type: string; id: string } }
  | { name: "watch-live"; params: { kind: string } }
  | { name: "search" }
  | { name: "browse" }
  | { name: "my-list"; params: { collection?: string } }
  | { name: "trailers" }
  | { name: "doomsday" }
  | { name: "calendar" }
  | { name: "cricket" }
  | { name: "f1" }
  | { name: "games" }
  | { name: "revibe" }
  | { name: "notifications" }
  | { name: "whats-new" }
  | { name: "settings" }
  | { name: "ott"; params: { id?: string } }
  | { name: "static"; params: { slug: string } }
  | { name: "install" }
  | { name: "auth"; params: { mode: string } };

interface Route {
  pattern: string;
  match: (params: Record<string, string>) => RouteMatch;
}

const ROUTES: Route[] = [
  { pattern: "/", match: () => ({ name: "home" }) },
  { pattern: "/movies", match: () => ({ name: "movies" }) },
  { pattern: "/tv-shows", match: () => ({ name: "tv-shows" }) },
  { pattern: "/anime", match: () => ({ name: "anime" }) },
  { pattern: "/browse", match: () => ({ name: "browse" }) },
  { pattern: "/search", match: () => ({ name: "search" }) },
  { pattern: "/trailers", match: () => ({ name: "trailers" }) },
  { pattern: "/doomsday", match: () => ({ name: "doomsday" }) },
  { pattern: "/calendar", match: () => ({ name: "calendar" }) },
  { pattern: "/cricket", match: () => ({ name: "cricket" }) },
  { pattern: "/f1", match: () => ({ name: "f1" }) },
  { pattern: "/games", match: () => ({ name: "games" }) },
  { pattern: "/revibe", match: () => ({ name: "revibe" }) },
  { pattern: "/notifications", match: () => ({ name: "notifications" }) },
  { pattern: "/whats-new", match: () => ({ name: "whats-new" }) },
  { pattern: "/settings", match: () => ({ name: "settings" }) },
  { pattern: "/my-list", match: () => ({ name: "my-list", params: {} }) },
  {
    pattern: "/my-list/:collection",
    match: (params) => ({ name: "my-list", params: { collection: params.collection } }),
  },
  // Standalone live players: /watch/f1 and /watch/cricket.
  {
    pattern: "/watch/:kind",
    match: (params) =>
      params.kind === "f1" || params.kind === "cricket"
        ? { name: "watch-live", params: { kind: params.kind } }
        : { name: "watch", params: { type: params.kind, id: "" } },
  },
  {
    pattern: "/watch/:type/:id",
    match: (params) => ({ name: "watch", params: { type: params.type, id: params.id } }),
  },
  // Provider directory. Declared before the /:type/:id catch-all so /ott/123
  // is a provider page, not an unknown title.
  { pattern: "/ott", match: () => ({ name: "ott", params: {} }) },
  { pattern: "/ott/:id", match: (params) => ({ name: "ott", params: { id: params.id } }) },
  // Legacy paths, kept working: next.config.mjs redirects /providers → /ott.
  { pattern: "/providers", match: () => ({ name: "ott", params: {} }) },
  { pattern: "/providers/:id", match: (params) => ({ name: "ott", params: { id: params.id } }) },
  // Detail routes. /anime/:id shares the shape of /movie/:id and /tv/:id.
  {
    pattern: "/:type/:id",
    match: (params) =>
      params.type === "movie" || params.type === "tv" || params.type === "anime"
        ? { name: "detail", params: { type: params.type, id: params.id } }
        : { name: "static", params: { slug: `${params.type}/${params.id}` } },
  },
  // Install surface. Declared before /:slug so it is not treated as content.
  { pattern: "/install", match: () => ({ name: "install" }) },
  { pattern: "/login", match: () => ({ name: "auth", params: { mode: "login" } }) },
  { pattern: "/signup", match: () => ({ name: "auth", params: { mode: "signup" } }) },
  { pattern: "/forgot-password", match: () => ({ name: "static", params: { slug: "forgot-password" } }) },
  { pattern: "/reset-password", match: () => ({ name: "static", params: { slug: "reset-password" } }) },
  // Static content pages.
  {
    pattern: "/:slug",
    match: (params) => ({ name: "static", params: { slug: params.slug } }),
  },
];

export function matchRoute(pathname: string): RouteMatch | null {
  const segments = pathname.replace(/\/+$/, "").split("/").filter(Boolean);

  for (const route of ROUTES) {
    const parts = route.pattern.split("/").filter(Boolean);
    if (parts.length !== segments.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      if (part.startsWith(":")) {
        params[part.slice(1)] = decodeURIComponent(segments[i]);
      } else if (part !== segments[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return route.match(params);
  }
  return null;
}
