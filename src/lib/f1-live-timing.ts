import "server-only";

import { f1DriverHeadshot } from "@/data/f1-driver-headshots";
import type {
  F1LapRow,
  F1ResultRow2,
  F1ResultsPayload,
  F1Session,
  F1Stint,
  F1WeatherSample,
} from "@/lib/f1";

// ---------------------------------------------------------------------------
// Official F1 live timing fallback.
//
// OpenF1 refuses every keyless request while a session is running, including
// historical sessions, and F1's static archive now requires an F1 TV token.
// The live timing hub itself still serves the timing tower anonymously:
//   POST /signalrcore/negotiate?negotiateVersion=1
//   POST/GET /signalrcore?id=<connectionToken>
//
// We use the LongPolling transport (four bounded requests) instead of opening a
// WebSocket, so this works identically in Node and in Workers. The subscribe
// response is a complete snapshot of the timing tower, stints, weather and
// race-control state. CarData.z and Position.z are subscription-gated by F1
// and are deliberately not requested.
//
// This is not a synthetic fallback: every value below comes from the official
// timing feed. It is only used when OpenF1 cannot answer.
// ---------------------------------------------------------------------------

const HUB = "https://livetiming.formula1.com/signalrcore";
const TOPICS = [
  "TimingData",
  "TimingAppData",
  "TimingStats",
  "DriverList",
  "SessionInfo",
  "SessionData",
  "WeatherData",
  "TrackStatus",
  "RaceControlMessages",
  "LapCount",
  "ExtrapolatedClock",
];
const RS = "\x1e";
const SNAPSHOT_TTL_MS = 15_000;

interface LiveTimingLine {
  Position?: string;
  BestLapTimes?: { Value?: string; Lap?: number }[];
  BestLapTime?: { Value?: string };
  LastLapTime?: { Value?: string };
  Stats?: { TimeDiffToFastest?: string; TimeDifftoPositionAhead?: string }[];
  Sectors?: { Value?: string }[];
  Speeds?: Record<string, { Value?: string }>;
  NumberOfLaps?: number;
  NumberOfPitStops?: number;
  Retired?: boolean;
  InPit?: boolean;
  PitOut?: boolean;
}

interface LiveStint {
  Compound?: string;
  TotalLaps?: number;
}

interface LiveDriver {
  RacingNumber?: string;
  Tla?: string;
  FullName?: string;
  FirstName?: string;
  LastName?: string;
  TeamName?: string;
  TeamColour?: string;
  HeadshotUrl?: string;
}

interface LiveSessionInfo {
  Key?: number;
  Name?: string;
  Type?: string;
  StartDate?: string;
  EndDate?: string;
  GmtOffset?: string;
  SessionStatus?: string;
  Meeting?: {
    Key?: number;
    Location?: string;
    Country?: { Code?: string; Name?: string };
  };
}

export interface LiveTimingSnapshot {
  SessionInfo?: LiveSessionInfo;
  TimingData?: {
    Lines?: Record<string, LiveTimingLine>;
    SessionPart?: number;
  };
  TimingAppData?: { Lines?: Record<string, { Stints?: LiveStint[] }> };
  TimingStats?: { Lines?: Record<string, { BestSectors?: { Value?: string }[] }> };
  DriverList?: Record<string, LiveDriver>;
  WeatherData?: {
    AirTemp?: string;
    TrackTemp?: string;
    Humidity?: string;
    Rainfall?: string;
    WindSpeed?: string;
    WindDirection?: string;
    Pressure?: string;
  };
}

let snapshotCache: { at: number; value: LiveTimingSnapshot | null } | null = null;

function parseClock(value: string | undefined | null): number | null {
  if (!value) return null;
  const parts = value.trim().split(":");
  if (parts.length < 2 || parts.length > 3) return null;
  const seconds = Number(parts.pop());
  const minutes = Number(parts.pop());
  const hours = parts.length ? Number(parts.pop()) : 0;
  if (![seconds, minutes, hours].every(Number.isFinite)) return null;
  return hours * 3600 + minutes * 60 + seconds;
}

/** Timing gaps arrive as "+0.759" / "+1 LAP”, not clock strings. */
function parseGap(value: string | undefined | null): number | null {
  if (!value) return null;
  const match = value.match(/[+-]?\d+(?:\.\d+)?/);
  if (!match) return null;
  const number = Number(match[0]);
  return Number.isFinite(number) ? number : null;
}

/** SessionInfo dates are local wall-clock with a separate GMT offset. */
function sessionInstant(date: string | undefined, offset: string | undefined): string | null {
  if (!date) return null;
  if (/[zZ]|[+-]\d{2}:\d{2}$/.test(date)) {
    const parsed = Date.parse(date);
    return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
  }
  const zone = offset?.match(/^([+-])?(\d{2}):(\d{2})/);
  const suffix = zone ? `${zone[1] ?? "+"}${zone[2]}:${zone[3]}` : "Z";
  const ms = Date.parse(`${date}${suffix}`);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

async function requestSnapshot(): Promise<LiveTimingSnapshot | null> {
  const negotiate = await fetch(`${HUB}/negotiate?negotiateVersion=1`, {
    method: "POST",
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!negotiate.ok) return null;
  const body = (await negotiate.json()) as { connectionToken?: string };
  if (!body.connectionToken) return null;

  // AWSALB sticky cookie: the hub load-balances across several backends.
  const setCookie = (
    negotiate.headers as Headers & { getSetCookie?: () => string[] }
  ).getSetCookie?.();
  const cookie = (setCookie ?? []).map((entry) => entry.split(";")[0]).join("; ");
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "text/plain;charset=UTF-8",
    ...(cookie ? { Cookie: cookie } : {}),
  };
  const url = `${HUB}?id=${encodeURIComponent(body.connectionToken)}`;
  const post = (payload: unknown) =>
    fetch(url, {
      method: "POST",
      headers,
      body: `${JSON.stringify(payload)}${RS}`,
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });

  // Start the long-poll transport, then send the SignalR handshake and the
  // topic subscription. Each request is small; the upstream holds the poll
  // until the snapshot is ready.
  await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(8_000) });
  const handshake = await post({ protocol: "json", version: 1 });
  if (!handshake.ok) return null;
  const subscribe = await post({
    type: 1,
    invocationId: "1",
    target: "Subscribe",
    arguments: [TOPICS],
  });
  if (!subscribe.ok) return null;

  for (let attempt = 0; attempt < 3; attempt++) {
    const poll = await fetch(url, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    if (!poll.ok) continue;
    const text = await poll.text();
    for (const frame of text.split(RS)) {
      if (!frame.trim()) continue;
      try {
        const message = JSON.parse(frame) as {
          type?: number;
          result?: LiveTimingSnapshot;
        };
        if (message.type === 3 && message.result?.SessionInfo) {
          return message.result;
        }
      } catch {
        // A partial/malformed frame is skipped; the next poll may carry it.
      }
    }
  }
  return null;
}

/** Official live-timing snapshot, cached briefly so polling collapses. */
export async function getLiveTimingSnapshot(): Promise<LiveTimingSnapshot | null> {
  if (snapshotCache && Date.now() - snapshotCache.at < SNAPSHOT_TTL_MS) {
    return snapshotCache.value;
  }
  let value: LiveTimingSnapshot | null = null;
  try {
    value = await requestSnapshot();
  } catch {
    value = null;
  }
  snapshotCache = { at: Date.now(), value };
  return value;
}

/** Map the official timing tower onto the payload the F1 page already uses. */
export function mapLiveTiming(
  snapshot: LiveTimingSnapshot,
  sessionKey: number
): F1ResultsPayload | null {
  const info = snapshot.SessionInfo;
  const startIso = sessionInstant(info?.StartDate, info?.GmtOffset);
  const endIso = sessionInstant(info?.EndDate, info?.GmtOffset);
  if (!info?.Key || info.Key !== sessionKey || !startIso) return null;

  const year = Number(info.StartDate?.slice(0, 4)) || new Date(startIso).getUTCFullYear();
  const session: F1Session = {
    session_key: info.Key,
    session_name: info.Name ?? info.Type ?? "Session",
    session_type: info.Type ?? "Session",
    meeting_key: info.Meeting?.Key ?? 0,
    location: info.Meeting?.Location ?? "",
    country_name: info.Meeting?.Country?.Name ?? "",
    country_code: info.Meeting?.Country?.Code ?? null,
    date_start: startIso,
    date_end: endIso,
    year,
  };

  const lines = snapshot.TimingData?.Lines ?? {};
  const stintsByDriver = snapshot.TimingAppData?.Lines ?? {};
  const drivers = snapshot.DriverList ?? {};

  const rows: F1ResultRow2[] = Object.entries(drivers).map(([number, driver]) => {
    const line = lines[number] ?? {};
    const stintsRaw = stintsByDriver[number]?.Stints ?? [];

    // Stint records are ordered; TotalLaps gives each run's length.
    const stints: F1Stint[] = [];
    let lapCursor = 1;
    for (const stint of stintsRaw) {
      const laps = Math.max(0, Number(stint.TotalLaps ?? 0));
      if (laps === 0) continue;
      stints.push({
        compound: stint.Compound ?? null,
        lapStart: lapCursor,
        lapEnd: lapCursor + laps - 1,
        laps,
      });
      lapCursor += laps;
    }

    const bestFromFeed =
      parseClock(line.BestLapTime?.Value) ??
      [...(line.BestLapTimes ?? [])]
        .reverse()
        .map((entry) => parseClock(entry.Value))
        .find((value): value is number => value != null) ??
      null;

    const laps: F1LapRow[] = (line.BestLapTimes ?? [])
      .filter((entry) => entry.Lap != null && parseClock(entry.Value) != null)
      .map((entry) => ({
        lap: entry.Lap as number,
        time: parseClock(entry.Value),
        s1: null,
        s2: null,
        s3: null,
        // The tower publishes only the lap number, not its wall-clock start.
        // Keep the session start rather than inventing a timestamp.
        dateStart: startIso,
        deleted: false,
        compound: stints.find((s) => (entry.Lap as number) >= s.lapStart && (entry.Lap as number) <= (s.lapEnd ?? 0))?.compound ?? null,
        speed: null,
        pitOut: false,
      }))
      .sort((a, b) => a.lap - b.lap);

    return {
      driverNumber: Number(driver.RacingNumber ?? number),
      fullName: driver.FullName ?? [driver.FirstName, driver.LastName].filter(Boolean).join(" "),
      acronym: driver.Tla ?? String(number),
      teamName: driver.TeamName ?? "",
      teamColour: driver.TeamColour ?? "",
      headshotUrl:
        driver.HeadshotUrl ??
        f1DriverHeadshot(session.year, driver.Tla ?? String(number)),
      position: Number(line.Position) || null,
      dnf: Boolean(line.Retired),
      dns: false,
      officialGap: parseGap(line.Stats?.[0]?.TimeDiffToFastest),
      laps,
      stints,
      best: bestFromFeed,
      lapCount: Number(line.NumberOfLaps ?? laps.length),
    };
  });

  if (!rows.length) return null;
  rows.sort((a, b) => {
    if (a.position != null && b.position != null) return a.position - b.position;
    if (a.position != null) return -1;
    if (b.position != null) return 1;
    return a.acronym.localeCompare(b.acronym);
  });

  const sessionBest = rows.reduce<number | null>(
    (best, row) => (row.best != null && (best == null || row.best < best) ? row.best : best),
    null
  );
  const maxLap = rows.reduce((max, row) => Math.max(max, row.lapCount), 0);
  const finalGap: Record<number, number> = {};
  for (const row of rows) {
    if (row.position !== 1 && row.officialGap != null) finalGap[row.driverNumber] = row.officialGap;
  }

  const weather = snapshot.WeatherData;
  const weatherSamples: F1WeatherSample[] = weather
    ? [
        {
          date: new Date().toISOString(),
          airTemperature: weather.AirTemp != null ? Number(weather.AirTemp) : null,
          trackTemperature: weather.TrackTemp != null ? Number(weather.TrackTemp) : null,
          humidity: weather.Humidity != null ? Number(weather.Humidity) : null,
          rainfall: weather.Rainfall != null ? Number(weather.Rainfall) : null,
          windSpeed: weather.WindSpeed != null ? Number(weather.WindSpeed) : null,
          windDirection: weather.WindDirection != null ? Number(weather.WindDirection) : null,
          pressure: weather.Pressure != null ? Number(weather.Pressure) : null,
        },
      ]
    : [];

  const now = Date.now();
  const isLive =
    info.SessionStatus === "Started" ||
    (endIso != null && now >= Date.parse(startIso) && now <= Date.parse(endIso));

  return {
    nowUtc: new Date(now).toISOString(),
    session,
    isLive,
    sessionBest,
    maxLap,
    finalGap,
    weather: weatherSamples,
    results: rows,
  };
}

/** Live results for the current session, or null when the hub has no match. */
export async function getF1LiveResults(sessionKey: number): Promise<F1ResultsPayload | null> {
  const snapshot = await getLiveTimingSnapshot();
  return snapshot ? mapLiveTiming(snapshot, sessionKey) : null;
}
