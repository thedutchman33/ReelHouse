// ---------------------------------------------------------------------------
// Pure cricket-stats mapping.
//
// This module is deliberately free of I/O: it takes the generated index (or the
// slices of it) as an argument and returns the API shapes. That is what lets the
// Next.js app read the index from disk and the Cloudflare Worker read the same
// data as pre-split static assets, while *both* produce byte-identical payloads
// from one implementation.
//
// src/lib/cricket/stats-db.ts is the Node loader; worker/lib/cricket-store.ts is
// the edge loader. Neither contains mapping logic.
// ---------------------------------------------------------------------------
import type { Gender, MatchFormat } from "./types";
import type {
  CricketRole,
  StatsH2HResponse,
  StatsLastEncounter,
  StatsMatch,
  StatsPair,
  StatsPlayer,
  StatsPlayerSummary,
  StatsRoster,
  StatsSeason,
  StatsTeam,
  StatsTeamH2HResponse,
  StatsTeamRecord,
} from "./stats-types";

export const FORMATS: MatchFormat[] = ["Test", "ODI", "T20I"];

export interface RawPlayer {
  id: string;
  name: string;
  gender: Gender;
  team: string;
  role: CricketRole;
  last: string;
  first: string;
  matches: number;
  bat: {
    inns: number;
    runs: number;
    balls: number;
    no: number;
    hs: number;
    hsNo: boolean;
    fours: number;
    sixes: number;
    outs: number;
    hundreds: number;
    fifties: number;
    ducks: number;
    catches: number;
    dots: number;
    formats: Array<{
      m: number;
      inns: number;
      runs: number;
      balls: number;
      no: number;
      hs: number;
      hsNo: boolean;
      fours: number;
      sixes: number;
      outs: number;
      hundreds: number;
      fifties: number;
      ducks: number;
      dots: number;
    }>;
  };
  bowl: {
    inns: number;
    balls: number;
    runs: number;
    wkts: number;
    bestW: number;
    bestR: number;
    five: number;
    dots: number;
    formats: Array<{
      m: number;
      inns: number;
      balls: number;
      runs: number;
      wkts: number;
      bestW: number;
      bestR: number;
      five: number;
      dots: number;
    }>;
  };
  seasons: number[][];
}

export interface RawTeam {
  name: string;
  code: string;
  gender: Gender;
  last: string;
  bat: number[];
  bowl: number[];
  all: number[];
}

export interface RawMatch {
  d: string;
  v: string;
  c: string;
  a: string;
  b: string;
  w: string;
  r: string;
  f: number;
  g: Gender;
}

export interface RawIndex {
  generatedAt: string;
  maxDate: string;
  cutoff: string;
  players: RawPlayer[];
  teams: Record<string, RawTeam>;
  pairs: Record<string, number[]>;
  records: Record<string, number[]>;
  matches: RawMatch[];
}

export interface PreferredPlayer {
  name: string;
  iccId?: string;
}

export type PreferredLookup = (id: string) => PreferredPlayer | null;

const NO_PREFERRED: PreferredLookup = () => null;

/** A match row by index, or null when the index is out of range. */
export function mapMatch(matches: RawMatch[], index: number): StatsMatch | null {
  const row = matches[index];
  if (!row) return null;
  return {
    date: row.d,
    venue: row.v,
    city: row.c,
    teamA: row.a,
    teamB: row.b,
    winner: row.w,
    result: row.r,
    format: FORMATS[row.f] ?? "ODI",
    gender: row.g,
  };
}

function summary(
  player: RawPlayer,
  index: number,
  preferred: PreferredLookup
): StatsPlayerSummary {
  const preferredEntry = preferred(player.id);
  return {
    index,
    id: player.id,
    name: preferredEntry?.name ?? player.name,
    iccId: preferredEntry?.iccId ?? null,
    gender: player.gender,
    team: player.team,
    role: player.role,
    first: player.first,
    last: player.last,
    matches: player.matches,
  };
}

/** One player's full career payload. */
export function mapPlayer(
  player: RawPlayer,
  index: number,
  preferred: PreferredLookup = NO_PREFERRED
): StatsPlayer {
  const seasons: StatsSeason[] = player.seasons.map((row) => ({
    year: row[0],
    matches: row[1],
    runs: row[2],
    balls: row[3],
    wickets: row[4],
    bowlBalls: row[5],
  }));
  return {
    ...summary(player, index, preferred),
    bat: {
      innings: player.bat.inns,
      runs: player.bat.runs,
      balls: player.bat.balls,
      notOuts: player.bat.no,
      highScore: player.bat.hs,
      highScoreNotOut: player.bat.hsNo,
      fours: player.bat.fours,
      sixes: player.bat.sixes,
      outs: player.bat.outs,
      hundreds: player.bat.hundreds,
      fifties: player.bat.fifties,
      ducks: player.bat.ducks,
      catches: player.bat.catches,
      dots: player.bat.dots,
      formats: player.bat.formats.map((row, formatIndex) => ({
        format: FORMATS[formatIndex] ?? "ODI",
        matches: row.m,
        innings: row.inns,
        runs: row.runs,
        balls: row.balls,
        notOuts: row.no,
        highScore: row.hs,
        highScoreNotOut: row.hsNo,
        fours: row.fours,
        sixes: row.sixes,
        outs: row.outs,
        hundreds: row.hundreds,
        fifties: row.fifties,
        ducks: row.ducks,
        dots: row.dots,
      })),
    },
    bowl: {
      innings: player.bowl.inns,
      balls: player.bowl.balls,
      runs: player.bowl.runs,
      wickets: player.bowl.wkts,
      bestWickets: player.bowl.bestW,
      bestRuns: player.bowl.bestR,
      fiveWickets: player.bowl.five,
      dots: player.bowl.dots,
      formats: player.bowl.formats.map((row, formatIndex) => ({
        format: FORMATS[formatIndex] ?? "ODI",
        matches: row.m,
        innings: row.inns,
        balls: row.balls,
        runs: row.runs,
        wickets: row.wkts,
        bestWickets: row.bestW,
        bestRuns: row.bestR,
        fiveWickets: row.five,
        dots: row.dots,
      })),
    },
    seasons,
  };
}

/** The batter-vs-bowler record, or null when the pair has never met. */
export function mapPair(
  pairs: Record<string, number[]>,
  batter: number,
  bowler: number
): StatsPair | null {
  const row = pairs[`${batter}|${bowler}`];
  if (!row) return null;
  const balls = row[0];
  const runs = row[1];
  const fours = row[2];
  const sixes = row[3];
  const dismissals = row[4];
  const dots = row[5];
  const byFormat = FORMATS.map((format, index) => {
    const base = 7 + index * 4;
    return {
      format,
      matches: row[base],
      balls: row[base + 1],
      runs: row[base + 2],
      dismissals: row[base + 3],
      strikeRate: row[base + 1] > 0 ? (row[base + 2] / row[base + 1]) * 100 : null,
    };
  }).filter((entry) => entry.matches > 0);
  return {
    balls,
    runs,
    fours,
    sixes,
    dismissals,
    dots,
    matches: row[6],
    strikeRate: balls > 0 ? (runs / balls) * 100 : null,
    dotPct: balls > 0 ? (dots / balls) * 100 : null,
    boundaryPct: balls > 0 ? ((fours + sixes) / balls) * 100 : null,
    average: dismissals > 0 ? runs / dismissals : null,
    runningBalls: Math.max(0, balls - dots - fours - sixes),
    byFormat,
    dismissalsByType: [
      { label: "Bowled", value: row[19] },
      { label: "Caught", value: row[20] },
      { label: "LBW", value: row[21] },
      { label: "Stumped", value: row[22] },
      { label: "Other", value: row[23] },
    ],
  };
}

/** The roster (summaries + teams) for one gender. */
export function buildRoster(
  index: RawIndex,
  gender: Gender,
  preferred: PreferredLookup = NO_PREFERRED
): StatsRoster {
  const players: StatsPlayerSummary[] = [];
  index.players.forEach((player, playerIndex) => {
    if (player.gender !== gender) return;
    players.push(summary(player, playerIndex, preferred));
  });
  const teams: StatsTeam[] = Object.values(index.teams)
    .filter((team) => team.gender === gender)
    .map((team) => ({
      name: team.name,
      code: team.code,
      gender: team.gender,
      last: team.last,
      bat: team.bat,
      bowl: team.bowl,
      all: team.all,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    generatedAt: index.generatedAt,
    maxDate: index.maxDate,
    cutoff: index.cutoff,
    players,
    teams,
  };
}

export function buildPlayer(
  index: RawIndex,
  playerIndex: number,
  preferred: PreferredLookup = NO_PREFERRED
): StatsPlayer | null {
  if (!Number.isInteger(playerIndex) || playerIndex < 0) return null;
  const player = index.players[playerIndex];
  if (!player) return null;
  return mapPlayer(player, playerIndex, preferred);
}

export function buildPlayerH2H(
  index: RawIndex,
  batter: number,
  bowler: number,
  preferred: PreferredLookup = NO_PREFERRED
): StatsH2HResponse | null {
  const batterPlayer = buildPlayer(index, batter, preferred);
  const bowlerPlayer = buildPlayer(index, bowler, preferred);
  if (!batterPlayer || !bowlerPlayer) return null;
  const pair = mapPair(index.pairs, batter, bowler);
  const row = index.pairs[`${batter}|${bowler}`];
  let last: StatsLastEncounter | null = null;
  if (row && row[24] >= 0) {
    const match = mapMatch(index.matches, row[24]);
    if (match) {
      last = {
        match,
        runs: row[25],
        balls: row[26],
        fours: row[27],
        sixes: row[28],
        out: row[29] === 1,
      };
    }
  }
  return { batter: batterPlayer, bowler: bowlerPlayer, pair, last };
}

export function buildTeamH2H(
  index: RawIndex,
  teamA: string,
  teamB: string,
  preferred: PreferredLookup = NO_PREFERRED
): StatsTeamH2HResponse {
  const roster = buildRoster(index, teamA.endsWith(" Women") ? "women" : "men", preferred);
  const teams = roster.teams.filter((team) => team.name === teamA || team.name === teamB);
  const [first] = [teamA, teamB].sort();
  const row = index.records[`${first}|${[teamA, teamB].sort()[1]}`];
  if (!row) return { teams, record: null };
  const aFirst = teamA === first;
  const byFormat = FORMATS.map((format, index2) => ({
    format,
    matches: row[1 + index2],
    winsA: row[(aFirst ? 4 : 7) + index2],
    winsB: row[(aFirst ? 7 : 4) + index2],
  })).filter((entry) => entry.matches > 0);
  const last = mapMatch(index.matches, row[13]);
  const record: StatsTeamRecord = {
    teamA,
    teamB,
    matches: row[0],
    winsA: (aFirst ? row[4] : row[7]) + (aFirst ? row[5] : row[8]) + (aFirst ? row[6] : row[9]),
    winsB: (aFirst ? row[7] : row[4]) + (aFirst ? row[8] : row[5]) + (aFirst ? row[9] : row[6]),
    draws: row[10],
    ties: row[11],
    noResults: row[12],
    byFormat,
    last,
  };
  return { teams, record };
}

export function activeTeamNames(index: RawIndex, gender: Gender): string[] {
  return Object.values(index.teams)
    .filter((team) => team.gender === gender)
    .map((team) => team.name)
    .sort((a, b) => a.localeCompare(b));
}

/** The match index a pair's most recent encounter points at. */
export function lastMatchIndex(
  pairs: Record<string, number[]>,
  batter: number,
  bowler: number
): number {
  const row = pairs[`${batter}|${bowler}`];
  return row ? row[24] : -1;
}
