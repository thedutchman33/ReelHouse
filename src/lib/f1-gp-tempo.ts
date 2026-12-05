import "server-only";

import { f1DriverHeadshot } from "@/data/f1-driver-headshots";
import type {
  F1LapPick,
  F1LapRow,
  F1LapSample,
  F1LapTelemetry,
  F1LapTelemetryPayload,
  F1ResultRow2,
  F1ResultsPayload,
  F1Session,
  F1Stint,
  F1TrackPath,
  F1WeatherSample,
} from "@/lib/f1";

// ---------------------------------------------------------------------------
// GP-Tempo's free archive API.
//
// GP-Tempo publishes the same FastF1/OpenF1-derived session data it renders:
//   /api/events?year=…                       rounds + sessions
//   /api/results?year=&event=&session=       classification
//   /api/laps?year=&event=&session=&driver=  every lap, sectors, tyres, speeds
//   /api/telemetry?…&lapnumber=              speed/throttle/brake/gear/RPM/DRS
//   /api/circuit?year=&event=                corner geometry
//
// This is the free archive path. It is only used when OpenF1 cannot answer
// (OpenF1 blocks every keyless request while a live session is running) and
// the session has already been published by GP-Tempo — normally ~20 minutes
// after it ends. Nothing here is synthesized: every value is the provider's
// recorded value.
// ---------------------------------------------------------------------------

const GP = "https://www.gp-tempo.com/api";
const EVENTS_TTL_MS = 5 * 60_000;
const RESULTS_TTL_MS = 5 * 60_000;

interface GpSession {
  SessionId: number;
  SessionName: string;
  ResultsAvailable: boolean;
  QualiLike: boolean;
}

interface GpEvent {
  RoundNumber: number;
  EventName: string;
  EventDate: string;
  Location: string;
  Country: string;
  Sessions: GpSession[];
}

interface GpResult {
  Position: number | null;
  Driver: string;
  Colour: string;
  DriverNumber: string;
  HasLaps: boolean;
}

interface GpLap {
  Position: number | null;
  LapNumber: number;
  Year: number;
  RoundNumber: number;
  Session: number;
  Time: number | null;
  Driver: string;
  DriverNumber: string;
  LapTime: number | null;
  Stint: number | null;
  PitOutTime: number | null;
  PitInTime: number | null;
  Sector1Time: number | null;
  Sector2Time: number | null;
  Sector3Time: number | null;
  SpeedST: number | null;
  IsPersonalBest: boolean;
  Compound: string | null;
  Team: string;
  LapStartDate: string | null;
  TrackStatus: string | null;
  Deleted: boolean;
  AirTemp: number | null;
  Humidity: number | null;
  Pressure: number | null;
  Rainfall: boolean | null;
  TrackTemp: number | null;
  WindDirection: number | null;
  WindSpeed: number | null;
  IsAccurate: boolean;
}

interface GpTelemetry {
  LapNumber: number;
  id: string;
  Distance: number[];
  Speed: number[];
  Throttle: number[];
  Brake: number[];
  Gear: number[];
  RPM: number[];
  DRS: number[];
  Time: number[];
  TrackMap: { x: number; y: number }[];
  LapTime: number | null;
  Sector1Time: number | null;
  Sector2Time: number | null;
  TeamColour?: string;
}

interface GpCircuit {
  Rotation: number;
  Corners: { Number: number; X: number; Y: number; Distance: number }[];
}

let eventsCache: { year: number; at: number; data: GpEvent[] } | null = null;
const resultsCache = new Map<string, { at: number; data: F1ResultsPayload | null }>();
const lapsCache = new Map<string, { at: number; data: GpLap[] }>();
const telemetryCache = new Map<string, { at: number; data: GpTelemetry | null }>();
const circuitCache = new Map<string, GpCircuit | null>();

function normalise(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** GP-Tempo's session labels: FP1/FP2/FP3, Qualifying, Sprint, Race. */
function sessionAlias(name: string): string {
  const key = normalise(name);
  if (key === "practice1" || key === "fp1") return "fp1";
  if (key === "practice2" || key === "fp2") return "fp2";
  if (key === "practice3" || key === "fp3") return "fp3";
  if (key.includes("sprintqualifying") || key.includes("sprintshootout")) return "sprintqualifying";
  if (key === "sprint") return "sprint";
  if (key === "qualifying") return "qualifying";
  if (key === "race") return "race";
  return key;
}

async function gpGet<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${GP}${path}`, {
      headers: { Accept: "application/json" },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function getEvents(year: number): Promise<GpEvent[]> {
  if (eventsCache && eventsCache.year === year && Date.now() - eventsCache.at < EVENTS_TTL_MS) {
    return eventsCache.data;
  }
  const data = (await gpGet<GpEvent[]>(`/events?year=${year}`)) ?? [];
  eventsCache = { year, at: Date.now(), data };
  return data;
}

interface ResolvedSession {
  year: number;
  event: GpEvent;
  session: GpSession;
}

async function resolveSession(session: F1Session): Promise<ResolvedSession | null> {
  const events = await getEvents(session.year);
  const targetLocation = normalise(session.location);
  const targetCountry = normalise(session.country_name);
  const targetSession = sessionAlias(session.session_name);
  const candidates = events.filter(
    (event) =>
      normalise(event.Location) === targetLocation ||
      normalise(event.Country) === targetCountry ||
      normalise(event.EventName).includes(targetLocation)
  );
  for (const event of candidates) {
    const match = event.Sessions.find((entry) => sessionAlias(entry.SessionName) === targetSession);
    if (match) return { year: session.year, event, session: match };
  }
  return null;
}

function parseGpDate(value: string | null): string | null {
  if (!value) return null;
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4}),?\s+(\d{2}):(\d{2}):(\d{2})/);
  if (!match) return null;
  const [, day, month, year, hour, minute, second] = match;
  const ms = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second)
  );
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

async function getLaps(resolved: ResolvedSession, driver: string): Promise<GpLap[]> {
  const key = `${resolved.year}:${resolved.event.RoundNumber}:${resolved.session.SessionId}:${driver}`;
  const cached = lapsCache.get(key);
  if (cached && Date.now() - cached.at < RESULTS_TTL_MS) return cached.data;
  const data =
    (await gpGet<GpLap[]>(
      `/laps?year=${resolved.year}&event=${resolved.event.RoundNumber}&session=${resolved.session.SessionId}&driver=${encodeURIComponent(driver)}`
    )) ?? [];
  lapsCache.set(key, { at: Date.now(), data });
  return data;
}

function buildStints(laps: GpLap[]): F1Stint[] {
  const groups = new Map<number, GpLap[]>();
  for (const lap of laps) {
    const stint = lap.Stint ?? 0;
    const list = groups.get(stint) ?? [];
    list.push(lap);
    groups.set(stint, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, list]) => {
      const ordered = [...list].sort((a, b) => a.LapNumber - b.LapNumber);
      return {
        compound: ordered.find((lap) => lap.Compound)?.Compound ?? null,
        lapStart: ordered[0].LapNumber,
        lapEnd: ordered[ordered.length - 1].LapNumber,
        laps: ordered.length,
      };
    });
}

function toLapRow(lap: GpLap): F1LapRow {
  return {
    lap: lap.LapNumber,
    time: lap.LapTime,
    s1: lap.Sector1Time,
    s2: lap.Sector2Time,
    s3: lap.Sector3Time,
    dateStart: parseGpDate(lap.LapStartDate) ?? new Date(lap.Year, 0, 1).toISOString(),
    deleted: Boolean(lap.Deleted) || lap.IsAccurate === false,
    compound: lap.Compound,
    speed: lap.SpeedST,
    pitOut: lap.PitOutTime != null,
  };
}

/** Session classification + every lap, in the shape the F1 page consumes. */
export async function getGpTempoResults(session: F1Session): Promise<F1ResultsPayload | null> {
  const cacheKey = String(session.session_key);
  const cached = resultsCache.get(cacheKey);
  if (cached && Date.now() - cached.at < RESULTS_TTL_MS) return cached.data;

  const resolved = await resolveSession(session);
  if (!resolved) {
    resultsCache.set(cacheKey, { at: Date.now(), data: null });
    return null;
  }

  // The events list can still say ResultsAvailable:false for a few minutes
  // after publication; the results endpoint is authoritative, so try it.
  const results =
    (await gpGet<GpResult[]>(
      `/results?year=${resolved.year}&event=${resolved.event.RoundNumber}&session=${resolved.session.SessionId}`
    )) ?? [];
  if (!results.length) {
    resultsCache.set(cacheKey, { at: Date.now(), data: null });
    return null;
  }

  const lapLists = await Promise.all(
    results.map((row) => (row.HasLaps ? getLaps(resolved, row.Driver) : Promise.resolve([])))
  );

  const isRace = session.session_type === "Race" || session.session_name === "Race";
  /** The archive's cumulative session clock at each driver's final lap. */
  const finalTimes = new Map<number, number>();
  const rows: F1ResultRow2[] = results.map((result, index) => {
    const laps = (lapLists[index] ?? [])
      .filter((lap) => lap.LapNumber != null)
      .sort((a, b) => a.LapNumber - b.LapNumber);
    const finalTime = laps[laps.length - 1]?.Time;
    if (finalTime != null) finalTimes.set(index, finalTime);
    const mapped = laps.map(toLapRow);
    const timed = mapped.filter((lap) => lap.time != null && !lap.deleted);
    const best = timed.reduce<number | null>(
      (value, lap) => (lap.time != null && (value == null || lap.time < value) ? lap.time : value),
      null
    );
    const last = laps[laps.length - 1];
    return {
      driverNumber: Number(result.DriverNumber) || Number(laps[0]?.DriverNumber) || 0,
      fullName: result.Driver,
      acronym: result.Driver,
      teamName: last?.Team ?? "",
      teamColour: result.Colour ?? "",
      headshotUrl: f1DriverHeadshot(resolved.year, result.Driver),
      position: result.Position,
      dnf: false,
      dns: false,
      officialGap: null,
      laps: mapped,
      stints: buildStints(laps),
      best,
      lapCount: laps.length,
    };
  });

  // GP-Tempo's result positions are the on-track order before post-race
  // penalties (2024 Abu Dhabi lists Piastri P2 and Sainz P3; the official
  // classification is Sainz P2, Piastri P10). The cumulative clock carries the
  // penalty, so order race finishers by laps completed and then final time.
  if (isRace) {
    const ordered = [...rows].sort((a, b) => {
      if (a.lapCount !== b.lapCount) return b.lapCount - a.lapCount;
      const at = finalTimes.get(results.findIndex((result) => result.Driver === a.acronym));
      const bt = finalTimes.get(results.findIndex((result) => result.Driver === b.acronym));
      if (at != null && bt != null && at !== bt) return at - bt;
      if (at != null) return -1;
      if (bt != null) return 1;
      return (a.position ?? 999) - (b.position ?? 999);
    });
    ordered.forEach((row, index) => {
      row.position = index + 1;
    });
  }

  const sessionBest = rows.reduce<number | null>(
    (value, row) => (row.best != null && (value == null || row.best < value) ? row.best : value),
    null
  );
  const maxLap = rows.reduce((max, row) => Math.max(max, row.lapCount), 0);

  // Practice/qualifying gaps are the real best-lap difference. Race gaps are
  // the official cumulative session clock at each driver's final lap — summing
  // lap times loses the standing-start lap and drifts by minutes.
  const finalGap: Record<number, number> = {};
  if (isRace) {
    const leader = rows.find((row) => row.position === 1);
    const leaderIndex = leader
      ? results.findIndex((result) => result.Driver === leader.acronym)
      : -1;
    const leaderTime = leaderIndex >= 0 ? finalTimes.get(leaderIndex) : undefined;
    if (leaderTime != null && leader != null) {
      rows.forEach((row) => {
        const index = results.findIndex((result) => result.Driver === row.acronym);
        const time = index >= 0 ? finalTimes.get(index) : undefined;
        // Lapped cars are labelled "+1 lap" by the table; only same-lap
        // finishers get a time gap.
        if (time != null && row.lapCount === leader.lapCount && time >= leaderTime) {
          finalGap[row.driverNumber] = time - leaderTime;
        }
      });
    }
  } else if (sessionBest != null) {
    for (const row of rows) {
      if (row.best != null && row.best > sessionBest) finalGap[row.driverNumber] = row.best - sessionBest;
    }
  }

  for (const row of rows) {
    if (!isRace && row.position !== 1) {
      row.officialGap =
        row.best != null && sessionBest != null && row.best > sessionBest ? row.best - sessionBest : null;
    }
  }

  // Weather samples are repeated per lap; keep one per lap-start timestamp.
  const weatherByDate = new Map<string, F1WeatherSample>();
  for (const laps of lapLists) {
    for (const lap of laps) {
      const date = parseGpDate(lap.LapStartDate);
      if (!date) continue;
      weatherByDate.set(date, {
        date,
        airTemperature: lap.AirTemp,
        trackTemperature: lap.TrackTemp,
        humidity: lap.Humidity,
        rainfall: lap.Rainfall == null ? null : lap.Rainfall ? 1 : 0,
        windSpeed: lap.WindSpeed,
        windDirection: lap.WindDirection,
        pressure: lap.Pressure,
      });
    }
  }

  const race = isRace
    ? (() => {
        const positions: Record<number, { lap: number; position: number }[]> = {};
        const pits: { driverNumber: number; lap: number; duration: number | null; stopDuration: number | null }[] = [];
        rows.forEach((row, index) => {
          const rawLaps = lapLists[index] ?? [];
          const series = rawLaps
            .filter((lap) => lap.Position != null)
            .map((lap) => ({ lap: lap.LapNumber, position: lap.Position as number }));
          if (series.length) positions[row.driverNumber] = series;
          for (const raw of rawLaps) {
            if (raw.PitInTime != null) {
              pits.push({
                driverNumber: row.driverNumber,
                lap: raw.LapNumber,
                duration: null,
                stopDuration: null,
              });
            }
          }
        });
        const grid: Record<number, number> = {};
        for (const [driver, series] of Object.entries(positions)) {
          if (series.length) grid[Number(driver)] = series[0].position;
        }
        return { positions, gaps: {}, pits, safetyCars: [], grid };
      })()
    : undefined;

  const payload: F1ResultsPayload = {
    nowUtc: new Date().toISOString(),
    session,
    isLive: false,
    sessionBest,
    maxLap,
    finalGap,
    weather: [...weatherByDate.values()].sort((a, b) => Date.parse(a.date) - Date.parse(b.date)),
    race,
    results: rows.sort((a, b) => {
      if (a.position != null && b.position != null) return a.position - b.position;
      if (a.position != null) return -1;
      if (b.position != null) return 1;
      return a.acronym.localeCompare(b.acronym);
    }),
  };
  resultsCache.set(cacheKey, { at: Date.now(), data: payload });
  return payload;
}

async function getTelemetry(
  resolved: ResolvedSession,
  driver: string,
  lap: number
): Promise<GpTelemetry | null> {
  const key = `${resolved.year}:${resolved.event.RoundNumber}:${resolved.session.SessionId}:${driver}:${lap}`;
  const cached = telemetryCache.get(key);
  if (cached && Date.now() - cached.at < RESULTS_TTL_MS) return cached.data;
  const data = await gpGet<GpTelemetry>(
    `/telemetry?year=${resolved.year}&event=${resolved.event.RoundNumber}&session=${resolved.session.SessionId}&driver=${encodeURIComponent(driver)}&lapnumber=${lap}`
  );
  telemetryCache.set(key, { at: Date.now(), data });
  return data;
}

async function getCircuit(resolved: ResolvedSession): Promise<GpCircuit | null> {
  const key = `${resolved.year}:${resolved.event.RoundNumber}`;
  if (circuitCache.has(key)) return circuitCache.get(key) ?? null;
  const data = await gpGet<GpCircuit>(
    `/circuit?year=${resolved.year}&event=${resolved.event.RoundNumber}&session=${resolved.session.SessionId}`
  );
  circuitCache.set(key, data);
  return data;
}

function normalisePath(
  trackMap: { x: number; y: number }[],
  distance: number[],
  corners: { Number: number; X: number; Y: number; Distance: number }[]
): F1TrackPath | null {
  if (!trackMap.length) return null;
  const xs = trackMap.map((point) => point.x);
  const ys = trackMap.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  return {
    x: xs.map((x) => ((x - minX) / spanX) * 100),
    y: ys.map((y) => ((y - minY) / spanY) * 100),
    dist: trackMap.map((_, index) => distance[index] ?? index),
    corners: corners.map((corner) => ({
      number: corner.Number,
      x: ((corner.X - minX) / spanX) * 100,
      y: ((corner.Y - minY) / spanY) * 100,
      dist: corner.Distance,
    })),
  };
}

function distanceAt(times: number[], distances: number[], target: number): number | null {
  if (!times.length || !distances.length) return null;
  if (target <= times[0]) return distances[0];
  if (target >= times[times.length - 1]) return distances[distances.length - 1];
  let lo = 0;
  let hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  const a = Math.max(0, lo - 1);
  const b = lo;
  const span = times[b] - times[a];
  const fraction = span === 0 ? 0 : (target - times[a]) / span;
  return distances[a] + fraction * (distances[b] - distances[a]);
}

/** GP-Tempo per-lap telemetry, mapped onto the GP-Tempo-style ReelHouse view. */
export async function getGpTempoLapTelemetry(
  session: F1Session,
  picks: F1LapPick[]
): Promise<F1LapTelemetryPayload | null> {
  const resolved = await resolveSession(session);
  if (!resolved) return null;
  const results =
    (await gpGet<GpResult[]>(
      `/results?year=${resolved.year}&event=${resolved.event.RoundNumber}&session=${resolved.session.SessionId}`
    )) ?? [];
  if (!results.length) return null;

  const lapsByDriver = new Map<string, GpLap[]>();
  const driverFor = (driverNumber: number) =>
    results.find((row) => Number(row.DriverNumber) === driverNumber)?.Driver ?? "";
  const out: F1LapTelemetry[] = [];
  let path: F1TrackPath | null = null;
  const circuit = await getCircuit(resolved);

  for (const pick of picks.slice(0, 4)) {
    const driver = driverFor(pick.driverNumber);
    if (!driver) continue;
    let laps = lapsByDriver.get(driver);
    if (!laps) {
      laps = await getLaps(resolved, driver);
      lapsByDriver.set(driver, laps);
    }
    const lap = laps.find((entry) => entry.LapNumber === pick.lap);
    if (!lap) continue;
    const telemetry = await getTelemetry(resolved, driver, pick.lap);
    if (!telemetry?.Speed?.length) continue;

    const times = telemetry.Time;
    const distances = telemetry.Distance;
    const sectorDistances: [number | null, number | null] = [
      lap.Sector1Time != null ? distanceAt(times, distances, lap.Sector1Time) : null,
      lap.Sector1Time != null && lap.Sector2Time != null
        ? distanceAt(times, distances, lap.Sector1Time + lap.Sector2Time)
        : null,
    ];

    if (!path) {
      path = normalisePath(telemetry.TrackMap ?? [], distances, circuit?.Corners ?? []);
    }

    // GP-Tempo samples at ~4 Hz; cap the trace at 450 points like OpenF1's
    // telemetry window so the SVG charts stay inside the Free CPU budget.
    const stride = Math.max(1, Math.ceil(telemetry.Speed.length / 450));
    const sampleIndices: number[] = [];
    for (let i = 0; i < telemetry.Speed.length; i += stride) sampleIndices.push(i);
    const lastIndex = telemetry.Speed.length - 1;
    if (sampleIndices[sampleIndices.length - 1] !== lastIndex) sampleIndices.push(lastIndex);
    const samples: F1LapSample[] = sampleIndices.map((index) => ({
      t: times[index] ?? index,
      dist: distances[index] ?? null,
      speed: telemetry.Speed[index],
      rpm: telemetry.RPM[index] ?? 0,
      gear: telemetry.Gear[index] ?? 0,
      throttle: Math.max(0, Math.min(100, telemetry.Throttle[index] ?? 0)),
      brake: Math.max(
        0,
        Math.min(
          100,
          (telemetry.Brake[index] ?? 0) > 1
            ? telemetry.Brake[index]
            : (telemetry.Brake[index] ?? 0) * 100
        )
      ),
      drs: telemetry.DRS[index] ?? 0,
    }));

    out.push({
      driverNumber: pick.driverNumber,
      acronym: driver,
      fullName: driver,
      teamName: lap.Team,
      teamColour: (telemetry.TeamColour ?? `#${results.find((row) => row.Driver === driver)?.Colour ?? "ffffff"}`).replace(/^#/, ""),
      lap: pick.lap,
      sessionKey: session.session_key,
      year: resolved.year,
      lapTime: telemetry.LapTime ?? lap.LapTime,
      sector1: telemetry.Sector1Time ?? lap.Sector1Time,
      sector2: telemetry.Sector2Time ?? lap.Sector2Time,
      sector3: lap.Sector3Time,
      compound: lap.Compound,
      sectorDistances,
      dateStart: parseGpDate(lap.LapStartDate) ?? session.date_start,
      sessionLabel: `${resolved.year} ${resolved.event.EventName} ${resolved.session.SessionName}`,
      samples,
    });
  }

  if (!out.length) return null;
  return {
    nowUtc: new Date().toISOString(),
    session,
    meeting: null,
    picks: out,
    path,
  };
}
