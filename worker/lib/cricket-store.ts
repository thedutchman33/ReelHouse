// ---------------------------------------------------------------------------
// Edge loader for the split cricket index.
//
// Each request reads only the slice it needs from the static-asset layer:
//   roster    → 1 file  (~250 KB)
//   player    → 1 file  (~1 KB)
//   h2h       → 4 files (2 players + 1 pair shard + 1 match shard)
//   team h2h  → 3 files (teams + records + 1 match shard)
//
// Nothing ever loads the 19 MB original. Mapping is delegated to
// src/lib/cricket/stats-core.ts, the module the Next.js app also uses.
// ---------------------------------------------------------------------------
import {
  buildPlayerH2H,
  buildTeamH2H,
  mapPlayer,
  type RawIndex,
  type RawMatch,
  type RawPlayer,
  type RawTeam,
} from "@/lib/cricket/stats-core";
import type {
  StatsH2HResponse,
  StatsPlayer,
  StatsRoster,
  StatsTeam,
  StatsTeamH2HResponse,
} from "@/lib/cricket/stats-types";
import type { Gender } from "@/lib/cricket/types";

/** Must match scripts/split-cricket-data.mjs exactly. */
export const PAIR_SHARDS = 128;
export const MATCH_SHARDS = 32;

const DATA_ORIGIN = "https://cricket-data.internal";

/** FNV-1a over UTF-16 code units — identical in the split script. */
export function shardOf(key: string, shards: number): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % shards;
}

interface AssetEnv {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
}

async function readJson<T>(env: AssetEnv, path: string): Promise<T | null> {
  const response = await env.ASSETS.fetch(
    new Request(`${DATA_ORIGIN}/cricket-data/${path}`)
  );
  if (!response.ok) return null;
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export function getRoster(env: AssetEnv, gender: Gender): Promise<StatsRoster | null> {
  return readJson<StatsRoster>(env, `roster-${gender}.json`);
}

export function getTeams(env: AssetEnv, gender: Gender): Promise<StatsTeam[] | null> {
  return readJson<StatsTeam[]>(env, `teams-${gender}.json`);
}

interface PlayerFile {
  p: RawPlayer;
  n: { name: string; iccId?: string } | null;
}

export async function getPlayer(
  env: AssetEnv,
  index: number
): Promise<StatsPlayer | null> {
  if (!Number.isInteger(index) || index < 0) return null;
  const file = await readJson<PlayerFile>(env, `player/${index}.json`);
  if (!file?.p) return null;
  return mapPlayer(file.p, index, (id) => (id === file.p.id ? file.n : null));
}

export async function getPlayerH2H(
  env: AssetEnv,
  batter: number,
  bowler: number
): Promise<StatsH2HResponse | null> {
  if (!Number.isInteger(batter) || !Number.isInteger(bowler)) return null;
  if (batter < 0 || bowler < 0 || batter === bowler) return null;

  const pairKey = `${batter}|${bowler}`;
  const [batterFile, bowlerFile, pairShard] = await Promise.all([
    readJson<PlayerFile>(env, `player/${batter}.json`),
    readJson<PlayerFile>(env, `player/${bowler}.json`),
    readJson<Record<string, number[]>>(
      env,
      `pairs/${shardOf(pairKey, PAIR_SHARDS)}.json`
    ),
  ]);
  if (!batterFile?.p || !bowlerFile?.p) return null;

  const row = pairShard?.[pairKey];
  const matchIndex = row ? row[24] : -1;
  const matchShard =
    matchIndex >= 0
      ? await readJson<Record<string, RawMatch>>(
          env,
          `matches/${matchIndex % MATCH_SHARDS}.json`
        )
      : null;

  // A synthetic single-pair index lets buildPlayerH2H — the exact function the
  // Node app calls — produce the payload. Indices are rebased to 0 and 1.
  const matches: RawMatch[] = [];
  if (matchShard && matchIndex >= 0) {
    matches[matchIndex] = matchShard[String(matchIndex)];
  }
  const synthetic: RawIndex = {
    generatedAt: "",
    maxDate: "",
    cutoff: "",
    players: [batterFile.p, bowlerFile.p],
    teams: {},
    pairs: row ? { "0|1": row } : {},
    records: {},
    matches,
  };

  const payload = buildPlayerH2H(synthetic, 0, 1, (id) => {
    if (id === batterFile.p.id) return batterFile.n;
    if (id === bowlerFile.p.id) return bowlerFile.n;
    return null;
  });
  if (!payload) return null;

  // The synthetic index rebases the two players to slots 0 and 1, so restore
  // the dataset indices the UI uses for links and follow-up lookups.
  payload.batter.index = batter;
  payload.bowler.index = bowler;
  return payload;
}

export async function getTeamH2H(
  env: AssetEnv,
  teamA: string,
  teamB: string
): Promise<StatsTeamH2HResponse> {
  const gender: Gender = teamA.endsWith(" Women") ? "women" : "men";
  const [teams, records] = await Promise.all([
    getTeams(env, gender),
    readJson<Record<string, number[]>>(env, "records.json"),
  ]);

  const synthetic: RawIndex = {
    generatedAt: "",
    maxDate: "",
    cutoff: "",
    players: [],
    teams: Object.fromEntries(
      (teams ?? []).map((team) => [team.name, team as unknown as RawTeam])
    ),
    pairs: {},
    records: records ?? {},
    matches: [],
  };

  // The record row points at the most recent match by global index; only that
  // shard is needed.
  const sorted = [teamA, teamB].sort();
  const row = synthetic.records[`${sorted[0]}|${sorted[1]}`];
  if (row && row[13] >= 0) {
    const matchShard = await readJson<Record<string, RawMatch>>(
      env,
      `matches/${row[13] % MATCH_SHARDS}.json`
    );
    if (matchShard) synthetic.matches[row[13]] = matchShard[String(row[13])];
  }

  return buildTeamH2H(synthetic, teamA, teamB, () => null);
}
