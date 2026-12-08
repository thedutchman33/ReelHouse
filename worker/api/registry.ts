// ---------------------------------------------------------------------------
// Registry of ported Next.js route handlers.
//
// Each entry points at the original `src/app/api/**/route.ts` module. Nothing is
// reimplemented: the Worker call path is
//
//   /api/x  →  handler(request, { params })  →  Response
//
// so the response the browser gets is produced by the same code that produced
// it on Vercel, including its own Cache-Control policy.
//
// Route handlers that cannot run in a Worker are deliberately absent:
//   * api/cricket/stats/*  — these read a 19 MB JSON file with node:fs. They are
//                            replaced by the chunked static-data endpoints in
//                            worker/api/cricket-stats.ts.
//   * api/moctale-image    — used `curl` via child_process; reimplemented with
//                            fetch in worker/api/moctale-image.ts.
//   * auth/callback        — Next-specific redirect handling; reimplemented in
//                            worker/api/auth.ts.
//   * api/revibe/releases  — removed outright: the Revibe download dialog now
//                            reads the latest GitHub release in the browser
//                            (src/components/revibe/releases.ts), so there is no
//                            server route (and no shared cache) to serve.
// ---------------------------------------------------------------------------

export type RouteHandler = (
  request: Request,
  context: { params: Promise<Record<string, string>> }
) => Response | Promise<Response>;

export interface HandlerModule {
  GET?: RouteHandler;
  POST?: RouteHandler;
  PUT?: RouteHandler;
  PATCH?: RouteHandler;
  DELETE?: RouteHandler;
  OPTIONS?: RouteHandler;
  HEAD?: RouteHandler;
}

/**
 * Route modules whose dynamic segments are typed literally (`{ tvId, season }`)
 * are structurally narrower than the generic registry signature. The registry
 * supplies exactly the params the pattern declares, so the widening cast is safe.
 */
function asModule(module: unknown): HandlerModule {
  return module as HandlerModule;
}

import * as browse from "../../src/app/api/browse/route";
import * as continueWatchingNext from "../../src/app/api/continue-watching/next/route";
import * as playback from "../../src/app/api/playback/route";
import * as history from "../../src/app/api/history/route";
import * as progress from "../../src/app/api/progress/route";
import * as feed from "../../src/app/api/feed/route";
import * as live from "../../src/app/api/live/route";
import * as moctaleSnapshot from "../../src/app/api/moctale/snapshot/route";
import * as calendarTracked from "../../src/app/api/calendar/tracked/route";
import * as search from "../../src/app/api/search/route";
import * as searchTrending from "../../src/app/api/search/trending/route";
import * as seasons from "../../src/app/api/seasons/[tvId]/[season]/route";
import * as f1Circuit from "../../src/app/api/f1/circuit/route";
import * as f1Schedule from "../../src/app/api/f1/schedule/route";
import * as f1Flyembed from "../../src/app/api/f1/flyembed/route";
import * as f1Track from "../../src/app/api/f1/track/route";
import * as f1Driver from "../../src/app/api/f1/driver/route";
import * as f1LapsLed from "../../src/app/api/f1/laps-led/route";
import * as f1Standings from "../../src/app/api/f1/standings/route";
import * as f1Telemetry from "../../src/app/api/f1/telemetry/route";
import * as f1Results from "../../src/app/api/f1/results/route";
import * as subtitlesSearch from "../../src/app/api/subtitles/search/route";
import * as subtitlesDownload from "../../src/app/api/subtitles/download/route";
import * as watchlist from "../../src/app/api/watchlist/route";
import * as trackingEvents from "../../src/app/api/tracking/events/route";
import * as trackingUpcoming from "../../src/app/api/tracking/upcoming/route";
import * as tracking from "../../src/app/api/tracking/route";
import * as cricket from "../../src/app/api/cricket/route";
import * as cricketRankings from "../../src/app/api/cricket/rankings/route";
import * as cricketSquad from "../../src/app/api/cricket/squad/route";
import * as cricketEmbed from "../../src/app/api/cricket/embed/route";
import * as cricketScorecard from "../../src/app/api/cricket/scorecard/route";
import * as cricketPlayer from "../../src/app/api/cricket/player/route";
import * as cricketPlayerPhotos from "../../src/app/api/cricket/player-photos/route";

export interface RouteEntry {
  method: keyof Omit<HandlerModule, never>;
  pattern: string;
  handler: RouteHandler;
}

/** [pattern, module] — patterns use :name for a dynamic segment. */
const MODULES: Array<[string, unknown]> = [
  ["/api/browse", browse],
  ["/api/continue-watching/next", continueWatchingNext],
  ["/api/playback", playback],
  ["/api/history", history],
  ["/api/progress", progress],
  ["/api/feed", feed],
  ["/api/live", live],
  ["/api/moctale/snapshot", moctaleSnapshot],
  ["/api/calendar/tracked", calendarTracked],
  ["/api/search", search],
  ["/api/search/trending", searchTrending],
  ["/api/seasons/:tvId/:season", seasons],
  ["/api/f1/circuit", f1Circuit],
  ["/api/f1/schedule", f1Schedule],
  ["/api/f1/flyembed", f1Flyembed],
  ["/api/f1/track", f1Track],
  ["/api/f1/driver", f1Driver],
  ["/api/f1/laps-led", f1LapsLed],
  ["/api/f1/standings", f1Standings],
  ["/api/f1/telemetry", f1Telemetry],
  ["/api/f1/results", f1Results],
  ["/api/subtitles/search", subtitlesSearch],
  ["/api/subtitles/download", subtitlesDownload],
  ["/api/watchlist", watchlist],
  ["/api/tracking/events", trackingEvents],
  ["/api/tracking/upcoming", trackingUpcoming],
  ["/api/tracking", tracking],
  ["/api/cricket", cricket],
  ["/api/cricket/rankings", cricketRankings],
  ["/api/cricket/squad", cricketSquad],
  ["/api/cricket/embed", cricketEmbed],
  ["/api/cricket/scorecard", cricketScorecard],
  ["/api/cricket/player", cricketPlayer],
  ["/api/cricket/player-photos", cricketPlayerPhotos],
];

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"] as const;

export const ROUTES: RouteEntry[] = [];

for (const [pattern, raw] of MODULES) {
  const module = asModule(raw);
  for (const method of METHODS) {
    const handler = module[method];
    if (handler) ROUTES.push({ pattern, method, handler });
  }
}

export interface ResolvedRoute {
  handler: RouteHandler;
  params: Record<string, string>;
}

/** Find a handler for this method+path, or null when nothing matches. */
export function resolveRoute(method: string, pathname: string): ResolvedRoute | null {
  const segments = pathname.replace(/\/+$/, "").split("/").filter(Boolean);

  for (const route of ROUTES) {
    if (route.method !== method) continue;
    const parts = route.pattern.split("/").filter(Boolean);
    if (parts.length !== segments.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      if (part.startsWith(":")) params[part.slice(1)] = decodeURIComponent(segments[i]);
      else if (part !== segments[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return { handler: route.handler, params };
  }
  return null;
}

/** Every path pattern the Worker answers (used by the 404 fallback + docs). */
export function knownApiPaths(): string[] {
  return [...new Set(ROUTES.map((route) => `${route.method} ${route.pattern}`))].sort();
}

/**
 * Methods this path supports, ignoring the requested one. Used to answer 405
 * (with an Allow header) where Next.js would, instead of a misleading 404.
 */
export function methodsFor(pathname: string): string[] {
  const segments = pathname.replace(/\/+$/, "").split("/").filter(Boolean);
  const methods = new Set<string>();
  for (const route of ROUTES) {
    const parts = route.pattern.split("/").filter(Boolean);
    if (parts.length !== segments.length) continue;
    let ok = true;
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      if (!part.startsWith(":") && part !== segments[i]) {
        ok = false;
        break;
      }
    }
    if (ok) methods.add(route.method);
  }
  return [...methods];
}
