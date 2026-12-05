import "server-only";

import { readFileSync } from "node:fs";
import path from "node:path";
import type { Gender, MatchFormat } from "./types";
import {
  activeTeamNames as coreActiveTeamNames,
  buildPlayer as coreBuildPlayer,
  buildPlayerH2H as coreBuildPlayerH2H,
  buildRoster as coreBuildRoster,
  buildTeamH2H as coreBuildTeamH2H,
  type PreferredLookup,
  type PreferredPlayer,
  type RawIndex,
  type RawMatch,
  type RawPlayer,
  type RawTeam,
} from "./stats-core";
import type {
  StatsH2HResponse,
  StatsPlayer,
  StatsRoster,
  StatsTeamH2HResponse,
} from "./stats-types";

// ---------------------------------------------------------------------------
// Node loader for the generated ball-by-ball index.
//
// `scripts/build-cricket-stats.py` aggregates Cricsheet's international archive
// into one compact file: career and season totals for every active player, every
// batter/bowler pair, and every team pair's match record. The file is read once
// per server process.
//
// All mapping lives in ./stats-core so the Cloudflare Worker — which reads the
// same data as pre-split static assets — returns identical payloads. This module
// is only the filesystem half.
// ---------------------------------------------------------------------------

export type { RawIndex, RawMatch, RawPlayer, RawTeam };

let cached: RawIndex | null = null;
let preferredPlayers: Record<string, PreferredPlayer> | null = null;

function db(): RawIndex {
  if (cached) return cached;
  const file = path.join(process.cwd(), "src", "lib", "cricket", "generated", "cricket-stats.json");
  cached = JSON.parse(readFileSync(file, "utf8")) as RawIndex;
  return cached;
}

function preferredPlayer(id: string): PreferredPlayer | null {
  if (!preferredPlayers) {
    const file = path.join(process.cwd(), "src", "lib", "cricket", "generated", "player-names.json");
    try {
      preferredPlayers = JSON.parse(readFileSync(file, "utf8")) as Record<string, PreferredPlayer>;
    } catch {
      preferredPlayers = {};
    }
  }
  return preferredPlayers[id] ?? null;
}

const preferred: PreferredLookup = preferredPlayer;

export function getStatsRoster(gender: Gender): StatsRoster {
  return coreBuildRoster(db(), gender, preferred);
}

export function getStatsPlayer(index: number): StatsPlayer | null {
  return coreBuildPlayer(db(), index, preferred);
}

export function getPlayerH2H(batter: number, bowler: number): StatsH2HResponse | null {
  return coreBuildPlayerH2H(db(), batter, bowler, preferred);
}

export function getTeamH2H(teamA: string, teamB: string): StatsTeamH2HResponse {
  return coreBuildTeamH2H(db(), teamA, teamB, preferred);
}

export function getActiveTeamNames(gender: Gender): string[] {
  return coreActiveTeamNames(db(), gender);
}

/** Unused import guard: MatchFormat is part of the public type surface. */
export type { MatchFormat };
