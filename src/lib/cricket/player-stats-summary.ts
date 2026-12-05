import type {
  MatchFormat,
  PlayerBattingStat,
  PlayerBowlingStat,
} from "./types";

export interface BattingSummary {
  matches: number;
  innings: number;
  notOuts: number;
  runs: number;
  balls: number;
  average: number | null;
  strikeRate: number | null;
  highScore: string | null;
  hundreds: number;
  fifties: number;
  ducks: number;
  fours: number;
  sixes: number;
  boundaryRuns: number;
  runningRuns: number;
  boundaryShare: number | null;
  boundaryRate: number | null;
  dotPct: number | null;
}

export interface BowlingSummary {
  matches: number;
  innings: number;
  balls: number;
  conceded: number;
  wickets: number;
  economy: number | null;
  average: number | null;
  strikeRate: number | null;
  best: string | null;
  fiveWickets: number;
  dotPct: number | null;
  boundaryPct: number | null;
}

export const INTERNATIONAL_FORMATS: MatchFormat[] = ["Test", "ODI", "T20I"];

export function internationalBatting(rows: PlayerBattingStat[]): PlayerBattingStat[] {
  return rows.filter((row) => row.format != null);
}

export function internationalBowling(rows: PlayerBowlingStat[]): PlayerBowlingStat[] {
  return rows.filter((row) => row.format != null);
}

function weighted(values: { value: number | null; weight: number }[]): number | null {
  const usable = values.filter((row) => row.value != null && row.weight > 0);
  const total = usable.reduce((sum, row) => sum + row.weight, 0);
  if (!usable.length || total === 0) return null;
  return usable.reduce((sum, row) => sum + (row.value ?? 0) * row.weight, 0) / total;
}

function highScoreOf(values: (string | null)[]): string | null {
  let best: string | null = null;
  let bestValue = -1;
  for (const value of values) {
    if (!value) continue;
    const parsed = Number(value.replace(/[^0-9]/g, ""));
    if (Number.isFinite(parsed) && parsed > bestValue) {
      best = value;
      bestValue = parsed;
    }
  }
  return best;
}

export function summariseBatting(rows: PlayerBattingStat[]): BattingSummary {
  const matches = rows.reduce((sum, row) => sum + row.matches, 0);
  const innings = rows.reduce((sum, row) => sum + row.innings, 0);
  const notOuts = rows.reduce((sum, row) => sum + row.notOuts, 0);
  const runs = rows.reduce((sum, row) => sum + row.runs, 0);
  const balls = rows.reduce((sum, row) => sum + row.balls, 0);
  const fours = rows.reduce((sum, row) => sum + row.fours, 0);
  const sixes = rows.reduce((sum, row) => sum + row.sixes, 0);
  const boundaryRuns = fours * 4 + sixes * 6;
  const outs = Math.max(0, innings - notOuts);
  return {
    matches,
    innings,
    notOuts,
    runs,
    balls,
    average: outs > 0 ? runs / outs : null,
    strikeRate: balls > 0 ? (runs / balls) * 100 : null,
    highScore: highScoreOf(rows.map((row) => row.highScore)),
    hundreds: rows.reduce((sum, row) => sum + row.hundreds, 0),
    fifties: rows.reduce((sum, row) => sum + row.fifties, 0),
    ducks: rows.reduce((sum, row) => sum + row.ducks, 0),
    fours,
    sixes,
    boundaryRuns,
    runningRuns: Math.max(0, runs - boundaryRuns),
    boundaryShare: runs > 0 ? (boundaryRuns / runs) * 100 : null,
    boundaryRate: balls > 0 ? ((fours + sixes) / balls) * 100 : null,
    dotPct: weighted(rows.map((row) => ({ value: row.dotPct, weight: row.balls }))),
  };
}

function bestBowlingOf(rows: PlayerBowlingStat[]): string | null {
  let best: { wickets: number; conceded: number; label: string } | null = null;
  for (const row of rows) {
    if (!row.best) continue;
    const match = /^(\d+)\s*[/-]\s*(\d+)/.exec(row.best);
    if (!match) continue;
    const wickets = Number(match[1]);
    const conceded = Number(match[2]);
    if (
      !best ||
      wickets > best.wickets ||
      (wickets === best.wickets && conceded < best.conceded)
    ) {
      best = { wickets, conceded, label: row.best };
    }
  }
  return best?.label ?? null;
}

export function summariseBowling(rows: PlayerBowlingStat[]): BowlingSummary {
  const matches = rows.reduce((sum, row) => sum + row.matches, 0);
  const innings = rows.reduce((sum, row) => sum + row.innings, 0);
  const balls = rows.reduce((sum, row) => sum + row.balls, 0);
  const conceded = rows.reduce((sum, row) => sum + row.runsConceded, 0);
  const wickets = rows.reduce((sum, row) => sum + row.wickets, 0);
  return {
    matches,
    innings,
    balls,
    conceded,
    wickets,
    economy: balls > 0 ? conceded / (balls / 6) : null,
    average: wickets > 0 ? conceded / wickets : null,
    strikeRate: wickets > 0 ? balls / wickets : null,
    best: bestBowlingOf(rows),
    fiveWickets: rows.reduce((sum, row) => sum + row.fiveWickets, 0),
    dotPct: weighted(rows.map((row) => ({ value: row.dotPct, weight: row.balls }))),
    boundaryPct: weighted(rows.map((row) => ({ value: row.boundaryPct, weight: row.balls }))),
  };
}

function metricValue(
  row: PlayerBattingStat | PlayerBowlingStat,
  metric: "runs" | "wickets" | "matches"
): number {
  if (metric === "matches") return row.matches;
  if (metric === "runs") return "runs" in row ? row.runs : 0;
  return "wickets" in row ? row.wickets : 0;
}

export function formatSplit(
  rows: PlayerBattingStat[] | PlayerBowlingStat[],
  metric: "runs" | "wickets"
): { label: MatchFormat; value: number }[] {
  return INTERNATIONAL_FORMATS.map((format) => ({
    label: format,
    value: rows
      .filter((row) => row.format === format)
      .reduce((sum, row) => sum + metricValue(row, metric), 0),
  })).filter((entry) => entry.value > 0);
}
