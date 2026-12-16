// ---------------------------------------------------------------------------
// Route code-splitting table.
//
// App.tsx builds its lazy components from these loaders, and route-prefetch.ts
// calls the same loaders on hover/focus/idle so the chunk is already in the
// module cache before a click. Keeping one list prevents the two from drifting.
// ---------------------------------------------------------------------------
import type { RouteMatch } from "./routes";

export const routeLoaders = {
  home: () => import("./pages/home"),
  browse: () => import("./pages/browse"),
  search: () => import("./pages/search"),
  detail: () => import("./pages/detail"),
  watch: () => import("./pages/watch"),
  trailers: () => import("./pages/trailers"),
  cricket: () => import("./pages/cricket"),
  f1: () => import("./pages/f1"),
  games: () => import("./pages/games"),
  revibe: () => import("./pages/revibe"),
  whatsNew: () => import("./pages/whats-new"),
  notifications: () => import("./pages/notifications"),
  settings: () => import("./pages/settings"),
  myList: () => import("./pages/my-list"),
  calendar: () => import("./pages/calendar"),
  ott: () => import("./pages/ott"),
  watchLive: () => import("./pages/watch-live"),
  misc: () => import("./pages/misc"),
  install: () => import("./pages/install"),
};

export function loaderForMatch(match: RouteMatch | null) {
  switch (match?.name) {
    case "home":
      return routeLoaders.home;
    case "movies":
    case "tv-shows":
    case "anime":
    case "browse":
      return routeLoaders.browse;
    case "search":
      return routeLoaders.search;
    case "detail":
      return routeLoaders.detail;
    case "watch":
      return routeLoaders.watch;
    case "trailers":
      return routeLoaders.trailers;
    case "calendar":
      return routeLoaders.calendar;
    case "cricket":
      return routeLoaders.cricket;
    case "f1":
      return routeLoaders.f1;
    case "games":
      return routeLoaders.games;
    case "revibe":
      return routeLoaders.revibe;
    case "notifications":
      return routeLoaders.notifications;
    case "whats-new":
      return routeLoaders.whatsNew;
    case "settings":
      return routeLoaders.settings;
    case "my-list":
      return routeLoaders.myList;
    case "ott":
      return routeLoaders.ott;
    case "watch-live":
      return routeLoaders.watchLive;
    case "static":
    case "auth":
      return routeLoaders.misc;
    case "install":
      return routeLoaders.install;
    default:
      return routeLoaders.misc;
  }
}
