// ---------------------------------------------------------------------------
// Document titles.
//
// The Next app rendered a per-page <title> on the server. The SPA is one
// document, so the same strings are applied here: static routes from the table
// below, data routes once their title is known. Keeping the brand casing and
// separators identical matters for tabs, history and bookmarks.
// ---------------------------------------------------------------------------
import { useEffect } from "react";
import type { RouteMatch } from "../routes";

const HOME_TITLE = "REELHOUSE - Movies, TV, Anime, Formula 1, Cricket & Games";

const STATIC_TITLES: Partial<Record<RouteMatch["name"], string>> = {
  home: HOME_TITLE,
  movies: "Movies | REELHOUSE",
  "tv-shows": "TV Shows | REELHOUSE",
  anime: "Anime | REELHOUSE",
  browse: "Browse | REELHOUSE",
  trailers: "Trailers | REELHOUSE",
  doomsday: "Prepare for Doomsday | REELHOUSE",
  calendar: "Release Calendar | REELHOUSE",
  cricket: "Cricket | REELHOUSE",
  f1: "Formula 1 | REELHOUSE",
  games: "Games | REELHOUSE",
  revibe: "ReVibe | REELHOUSE",
  notifications: "Notifications | REELHOUSE",
  "whats-new": "What's New | REELHOUSE",
  settings: "Settings | REELHOUSE",
  ott: "OTT | REELHOUSE",
};

const STATIC_PAGE_TITLES: Record<string, string> = {
  faq: "FAQ | REELHOUSE",
  terms: "Terms of Service | REELHOUSE",
  legal: "Legal & Privacy | REELHOUSE",
  dmca: "DMCA Policy | REELHOUSE",
};

export function titleForRoute(match: RouteMatch | null): string | null {
  if (!match) return HOME_TITLE;
  if (match.name === "static") return STATIC_PAGE_TITLES[match.params.slug] ?? null;
  return STATIC_TITLES[match.name] ?? null;
}

/** Applies a title for as long as it stays the same; null leaves it untouched. */
export function usePageTitle(title: string | null | undefined): void {
  useEffect(() => {
    if (title) document.title = title;
  }, [title]);
}
