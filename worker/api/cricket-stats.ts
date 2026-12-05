// ---------------------------------------------------------------------------
// Cricket statistics endpoints.
//
// These four replaced Next route handlers that read a 19 MB file with node:fs.
// The URL shapes, validation, status codes and bodies are identical; only the
// data source changed (split static assets instead of one in-memory index).
// ---------------------------------------------------------------------------
import type { Gender } from "@/lib/cricket/types";
import { cachedJson, json } from "../lib/cache";
import { getPlayer, getPlayerH2H, getRoster, getTeamH2H } from "../lib/cricket-store";

interface AssetEnv {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
}

const INDEX_PATTERN = /^\d{1,6}$/;

/** GET /api/cricket/stats/roster?gender=men|women */
export function roster(request: Request, ctx: ExecutionContext, env: AssetEnv): Promise<Response> {
  const gender: Gender =
    new URL(request.url).searchParams.get("gender") === "women" ? "women" : "men";
  return cachedJson(request, ctx, { ttl: 3600, stale: 86400 }, async () => {
    const data = await getRoster(env, gender);
    if (!data || data.teams.length === 0) {
      return json({ error: "roster_unavailable", gender }, { status: 502 });
    }
    return json(data, { ttl: 3600, stale: 86400 });
  });
}

/** GET /api/cricket/stats/player?index=N */
export function player(request: Request, ctx: ExecutionContext, env: AssetEnv): Promise<Response> {
  const value = new URL(request.url).searchParams.get("index");
  if (!value || !INDEX_PATTERN.test(value)) {
    return Promise.resolve(json({ error: "bad_player" }, { status: 400 }));
  }
  return cachedJson(request, ctx, { ttl: 3600, stale: 86400 }, async () => {
    const data = await getPlayer(env, Number(value));
    if (!data) return json({ error: "unknown_player" }, { status: 404 });
    return json({ player: data }, { ttl: 3600, stale: 86400 });
  });
}

/** GET /api/cricket/stats/h2h?batter=N&bowler=N */
export function h2h(request: Request, ctx: ExecutionContext, env: AssetEnv): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const batterRaw = params.get("batter");
  const bowlerRaw = params.get("bowler");
  if (!batterRaw || !bowlerRaw || !INDEX_PATTERN.test(batterRaw) || !INDEX_PATTERN.test(bowlerRaw)) {
    return Promise.resolve(json({ error: "bad_players" }, { status: 400 }));
  }
  const batter = Number(batterRaw);
  const bowler = Number(bowlerRaw);
  if (batter === bowler) {
    return Promise.resolve(json({ error: "same_player" }, { status: 400 }));
  }
  return cachedJson(request, ctx, { ttl: 3600, stale: 86400 }, async () => {
    const data = await getPlayerH2H(env, batter, bowler);
    if (!data) return json({ error: "unknown_player" }, { status: 404 });
    return json(data, { ttl: 3600, stale: 86400 });
  });
}

/** GET /api/cricket/stats/team-h2h?a=Team&b=Team */
export function teamH2H(
  request: Request,
  ctx: ExecutionContext,
  env: AssetEnv
): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const a = params.get("a")?.trim() ?? "";
  const b = params.get("b")?.trim() ?? "";
  if (!a || !b || a === b) {
    return Promise.resolve(json({ error: "bad_teams" }, { status: 400 }));
  }
  return cachedJson(request, ctx, { ttl: 3600, stale: 86400 }, async () => {
    const data = await getTeamH2H(env, a, b);
    // The original handler validated both names against the active team list.
    if (data.teams.length < 2) {
      return json({ error: "bad_teams" }, { status: 400 });
    }
    return json(data, { ttl: 3600, stale: 86400 });
  });
}
