import "server-only";

// ---------------------------------------------------------------------------
// Circuit facts for the season-calendar race sheet: track length, race
// distance, lap count, the outright lap record and the defending winner.
//
// Formula 1 publishes these on the official race page (the same numbers shown
// on formula1.com's circuit panel), so the page's embedded data is read and
// mapped by round. The defending winner is the previous season's winner at the
// same circuit, taken from the championship feed. Nothing is invented: a
// missing field stays null and the sheet simply omits that row.
// ---------------------------------------------------------------------------

const F1_WEB = "https://www.formula1.com";
const JOLPICA_BASE = process.env.JOLPICA_BASE ?? "https://api.jolpi.ca/ergast/f1";
const OF1 = "https://api.openf1.org/v1";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36";

export interface TrackInfo {
  round: number;
  slug: string | null;
  officialName: string | null;
  location: string | null;
  country: string | null;
  circuitType: string | null;
  circuitLengthKm: string | null;
  raceDistanceKm: string | null;
  laps: number | null;
  lapRecord: { time: string; driver: string; season: string } | null;
  defendingWinner: { name: string; team: string; season: number } | null;
}

/** One calendar card anchor carries its round number and race-page link. */
const CALENDAR_ANCHOR = /<a\b[^>]*href="\/en\/racing\/\d{4}\/([a-z0-9-]+)"[\s\S]*?<\/a>/g;
const ANCHOR_ROUND = /ROUND\s+(\d+)/i;

/** Round number → formula1.com race-page slug. Exported for tests. */
export function parseCalendarSlugs(html: string): Map<number, string> {
  const slugs = new Map<number, string>();
  for (const block of html.match(CALENDAR_ANCHOR) ?? []) {
    const round = Number(ANCHOR_ROUND.exec(block)?.[1]);
    const slug = /href="\/en\/racing\/\d{4}\/([a-z0-9-]+)"/.exec(block)?.[1];
    if (!Number.isInteger(round) || round < 1 || !slug) continue;
    slugs.set(round, slug);
  }
  return slugs;
}

/** Accent- and punctuation-insensitive comparison key. */
function key(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/** The race page embeds its record as escaped JSON inside an RSC payload. */
function readField(payload: string, name: string): string | null {
  const match = new RegExp(`"${name}"\\s*:\\s*"([^"]*)"`).exec(payload);
  return match ? match[1] : null;
}

async function fetchJson<T>(url: string, revalidate: number): Promise<T | null> {
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": UA },
      next: { revalidate },
      signal: AbortSignal.timeout(8000),
    });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

async function fetchText(url: string, revalidate: number): Promise<string | null> {
  try {
    const response = await fetch(url, {
      headers: { Accept: "text/html,application/json", "Accept-Language": "en-US", "User-Agent": UA },
      next: { revalidate },
      signal: AbortSignal.timeout(8000),
    });
    return response.ok ? await response.text() : null;
  } catch {
    return null;
  }
}

interface WinnerRow {
  season: string;
  circuitName: string;
  country: string;
  locality: string;
  driver: string;
  team: string;
}

/** Every round winner of one season, from the championship feed. */
async function seasonWinners(season: number): Promise<WinnerRow[]> {
  try {
    const response = await fetch(`${JOLPICA_BASE}/${season}/results/1.json?limit=100`, {
      headers: { Accept: "application/json", "User-Agent": UA },
      next: { revalidate: 60 * 60 * 12 },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return [];
    const json = (await response.json()) as {
      MRData?: {
        RaceTable?: {
          Races?: {
            season: string;
            Circuit?: { circuitName?: string; Location?: { country?: string; locality?: string } };
            Results?: { Driver?: { givenName?: string; familyName?: string }; Constructor?: { name?: string } }[];
          }[];
        };
      };
    };
    const races = json?.MRData?.RaceTable?.Races ?? [];
    return races.flatMap((race) => {
      const winner = race.Results?.[0];
      if (!winner?.Driver) return [];
      return [
        {
          season: race.season,
          circuitName: race.Circuit?.circuitName ?? "",
          country: race.Circuit?.Location?.country ?? "",
          locality: race.Circuit?.Location?.locality ?? "",
          driver: `${winner.Driver.givenName ?? ""} ${winner.Driver.familyName ?? ""}`.trim(),
          team: winner.Constructor?.name ?? "",
        },
      ];
    });
  } catch {
    return [];
  }
}

interface OpenF1Meeting {
  meeting_key: number;
  location: string | null;
  country_name: string | null;
  circuit_short_name: string | null;
  is_cancelled: boolean | null;
}

interface OpenF1Session {
  session_key: number;
  session_name: string;
}

interface OpenF1Result {
  position: number | null;
  driver_number: number | null;
}

interface OpenF1Driver {
  driver_number: number;
  full_name: string;
  team_name: string;
}

/**
 * The defending winner from OpenF1, used when the championship feed refuses
 * this request. Jolpica fronts its API with Cloudflare and answers Worker
 * egress with a challenge, which left every race sheet's winner blank.
 *
 * Only the previous season's meeting at *this* circuit is read — one meetings
 * call, then that meeting's race session, result and roster — so a venue with
 * no previous race costs a single upstream request.
 */
async function openF1Defender(
  season: number,
  officialName: string | null,
  location: string | null,
  country: string | null
): Promise<TrackInfo["defendingWinner"]> {
  // OpenF1's timing coverage starts in 2023.
  if (season < 2023) return null;
  const meetings = await fetchJson<OpenF1Meeting[]>(
    `${OF1}/meetings?year=${season}`,
    60 * 60 * 24
  );
  const live = (meetings ?? []).filter((meeting) => !meeting.is_cancelled);
  if (!live.length) return null;

  // Same matching order as the championship-feed lookup: official circuit
  // name, then city + country, then either one alone.
  const sameCountry = live.filter((row) => key(row.country_name) === key(country));
  const meeting =
    live.find((row) => key(row.circuit_short_name) === key(officialName)) ??
    live.find(
      (row) => key(row.location) === key(location) && key(row.country_name) === key(country)
    ) ??
    live.find((row) => key(row.location) === key(location)) ??
    // Only unambiguous when that season visited the country once.
    (sameCountry.length === 1 ? sameCountry[0] : undefined);
  if (!meeting) return null;

  const sessions = await fetchJson<OpenF1Session[]>(
    `${OF1}/sessions?meeting_key=${meeting.meeting_key}`,
    60 * 60 * 24
  );
  const race = sessions?.find((session) => session.session_name === "Race");
  if (!race) return null;

  const [results, drivers] = await Promise.all([
    fetchJson<OpenF1Result[]>(`${OF1}/session_result?session_key=${race.session_key}`, 60 * 60 * 24),
    fetchJson<OpenF1Driver[]>(`${OF1}/drivers?session_key=${race.session_key}`, 60 * 60 * 24),
  ]);
  const winner = results?.find((row) => row.position === 1);
  const driver = drivers?.find((row) => row.driver_number === winner?.driver_number);
  if (!driver?.full_name) return null;
  return { name: driver.full_name, team: driver.team_name ?? "", season };
}

/** The most recent previous-season winner at this circuit. */
function defendingWinner(
  winners: WinnerRow[],
  officialName: string | null,
  location: string | null,
  country: string | null,
  season: number
): TrackInfo["defendingWinner"] {
  const candidates = winners.filter((row) => Number(row.season) < season);
  if (!candidates.length) return null;
  // Circuit names are spelled differently by each feed ("Las Vegas Strip
  // Street Circuit" vs "Las Vegas Strip Circuit", "USA" vs "United States"),
  // so fall back through city and country once the exact name misses.
  const named = candidates.find((row) => key(row.circuitName) === key(officialName));
  const placed = candidates.find(
    (row) => key(row.locality) === key(location) && key(row.country) === key(country)
  );
  const byCity = candidates.find((row) => key(row.locality) === key(location));
  // A country alone only identifies a circuit when that season raced there
  // once; otherwise Madrid could inherit Barcelona's winner, or Austin Miami's.
  const byCountry = candidates.filter((row) => key(row.country) === key(country));
  const row = named ?? placed ?? byCity ?? (byCountry.length === 1 ? byCountry[0] : null);
  return row ? { name: row.driver, team: row.team, season: Number(row.season) } : null;
}

/** Resolved defenders per season + circuit; a completed race never changes. */
const defenderCache = new Map<
  string,
  { at: number; winner: TrackInfo["defendingWinner"] }
>();
const DEFENDER_TTL = 24 * 60 * 60 * 1000;
/** A miss can be a blocked upstream; retry it sooner than a real answer. */
const DEFENDER_MISS_TTL = 5 * 60 * 1000;

/**
 * The defending winner for a circuit, memoised. Repeated race sheets for the
 * same season + circuit (the calendar strip can open several) reuse the first
 * answer instead of re-querying Jolpica and OpenF1.
 */
async function resolveDefender(
  year: number,
  officialName: string | null,
  location: string | null,
  country: string | null
): Promise<TrackInfo["defendingWinner"]> {
  const cacheKey = `${year}:${key(officialName)}:${key(location)}:${key(country)}`;
  const hit = defenderCache.get(cacheKey);
  if (hit && Date.now() - hit.at < (hit.winner ? DEFENDER_TTL : DEFENDER_MISS_TTL)) {
    return hit.winner;
  }

  const winners = await seasonWinners(year - 1).catch(() => [] as WinnerRow[]);
  let winner = defendingWinner(winners, officialName, location, country, year);
  // Jolpica is the primary source; when it returns nothing (Cloudflare
  // challenge, rate limit, missing season), OpenF1 still has the same race.
  if (!winner) winner = await openF1Defender(year - 1, officialName, location, country);

  defenderCache.set(cacheKey, { at: Date.now(), winner });
  return winner;
}

/**
 * Circuit facts for one round of a season. `meetingName` is the schedule's own
 * meeting name: when formula1.com's page for that round names a different
 * Grand Prix, the lookup is refused rather than showing another circuit's
 * numbers.
 */
export async function getTrackInfo(
  year: number,
  round: number,
  meetingName: string | null
): Promise<TrackInfo | null> {
  if (!Number.isInteger(year) || !Number.isInteger(round) || round < 1) return null;

  const calendar = await fetchText(`${F1_WEB}/en/racing/${year}`, 60 * 60 * 6);
  const slug = calendar ? parseCalendarSlugs(calendar).get(round) ?? null : null;
  if (!slug) return null;

  const html = await fetchText(`${F1_WEB}/en/racing/${year}/${slug}`, 60 * 60 * 6);
  if (!html) return null;
  const payload = html.replace(/\\"/g, '"');

  const pageMeeting = readField(payload, "meetingName");
  if (meetingName && pageMeeting && !key(pageMeeting).startsWith(key(meetingName).slice(0, 12))) {
    return null;
  }

  const officialName = readField(payload, "circuitOfficialName");
  const location = readField(payload, "circuitLocation");
  const country = readField(payload, "circuitCountry");
  const lapsRaw = Number(readField(payload, "scheduledLapCount"));
  const fastestLapTime = readField(payload, "fastestLapTime");
  const fastestLapDriver = readField(payload, "fastestLapDriver");
  const fastestLapSeason = readField(payload, "fastestLapSeason");

  const defender = await resolveDefender(year, officialName, location, country);

  return {
    round,
    slug,
    officialName,
    location,
    country,
    circuitType: readField(payload, "circuitType"),
    circuitLengthKm: readField(payload, "trackLength"),
    raceDistanceKm: readField(payload, "scheduledDistance"),
    laps: Number.isFinite(lapsRaw) && lapsRaw > 0 ? lapsRaw : null,
    lapRecord:
      fastestLapTime && fastestLapDriver
        ? { time: fastestLapTime, driver: fastestLapDriver, season: fastestLapSeason ?? "" }
        : null,
    defendingWinner: defender,
  };
}
