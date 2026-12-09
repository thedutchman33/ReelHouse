import "server-only";

import { iccPortraitUrl, playerNameKey } from "../shared";
import type {
  Gender,
  MatchFormat,
  PlayerRankingRow,
  RankingSet,
  TeamRankingRow,
} from "../types";

// ---------------------------------------------------------------------------
// Official ICC rankings — free, keyless, and deliberately separated from every
// provider or calculated table on the page.
//
// icc-cricket.com server-renders its ranking payload into the RSC stream; there
// is no published public JSON API. This module reads that public HTML, extracts
// the embedded JSON, and normalises it into the same RankingSet shape the page
// already renders. If the markup changes the parser returns null and the page
// shows an unavailable state rather than inventing a table.
//
// Cached for six hours: the ICC updates its tables weekly, and re-reading a
// ~1.3 MB page per visitor would be wasteful.
// ---------------------------------------------------------------------------

export const ICC_RANKINGS_URL = "https://www.icc-cricket.com/rankings";
const REVALIDATE_SECONDS = 6 * 60 * 60;

type JsonObject = Record<string, unknown>;

interface RankRow extends JsonObject {
  no?: string;
  change?: string;
  rankdate?: string;
  Player_id?: string | number;
  Points?: string | number;
  Rating?: string | number;
  Matches?: string | number;
}

interface IccTable {
  "rank-type"?: string;
  rank_date?: string;
  rank?: RankRow[];
}

interface IccWidgetItem {
  compType?: string;
  data?: Record<string, IccTable | undefined>;
}

const GENDER_FORMAT: Record<string, { gender: Gender; format: MatchFormat }> = {
  test: { gender: "men", format: "Test" },
  odi: { gender: "men", format: "ODI" },
  t20: { gender: "men", format: "T20I" },
  testw: { gender: "women", format: "Test" },
  odiw: { gender: "women", format: "ODI" },
  t20w: { gender: "women", format: "T20I" },
};

function number(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const parsed = Number(value.replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function position(value: unknown, fallback: number): number {
  const parsed = typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** "(+4)" → 4, "(-2)" → -2, "( - )" → null. */
function movement(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = value.match(/([+-])\s*(\d+)/);
  if (!match) return null;
  const amount = Number(match[2]);
  return match[1] === "-" ? -amount : amount;
}

/**
 * ICC serves every ranked player's official portrait from the same Cloudinary
 * transform, keyed by Player_id. The transform crops it to the face, which is
 * exactly the round avatar treatment the ranking table uses.
 */
export function iccPlayerImage(playerId: unknown): string | null {
  return iccPortraitUrl(String(playerId ?? ""));
}

const imageChecks = new Map<string, { at: number; exists: boolean }>();
const IMAGE_CHECK_TTL_MS = REVALIDATE_SECONDS * 1000;

/**
 * The face transform answers with an identical grey silhouette for players
 * who have no portrait, so its presence proves nothing. The untransformed
 * asset is the reliable check: it 404s when the player has no photo.
 */
export async function iccPlayerImageExists(imageUrl: string | null): Promise<boolean> {
  if (!imageUrl) return false;
  const marker = "/image/upload/t_player-face/";
  if (!imageUrl.includes(marker)) return false;
  const now = Date.now();
  const cached = imageChecks.get(imageUrl);
  if (cached && now - cached.at < IMAGE_CHECK_TTL_MS) return cached.exists;
  try {
    const response = await fetch(imageUrl.replace(marker, "/image/upload/"), {
      method: "HEAD",
      next: { revalidate: REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(10_000),
    });
    imageChecks.set(imageUrl, { at: now, exists: response.ok });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Pulls the RSC flight chunks out of a Next-rendered page and joins them.
 * On an older plain-HTML page it simply returns the original markup.
 */
export function decodeIccFlight(html: string): string {
  const chunks: string[] = [];
  const pattern = /self\.__next_f\.push\((\[[\s\S]*?\])\)<\/script>/g;
  for (const match of html.matchAll(pattern)) {
    try {
      const payload = JSON.parse(match[1]) as unknown[];
      if (typeof payload[1] === "string") chunks.push(payload[1]);
    } catch {
      // One malformed chunk must not discard the rest of the payload.
    }
  }
  return chunks.length > 0 ? chunks.join("") : html;
}

/** Finds the balanced JSON array beginning at `start`. */
function arrayAt(text: string, start: number): string | null {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "[") depth += 1;
    else if (char === "]") {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

/**
 * Pure parser, exported so the official-data contract can be tested without
 * network access. Returns [] when the payload is absent or unrecognised.
 */
export function parseIccRankings(html: string): RankingSet[] {
  if (!html) return [];
  const flight = decodeIccFlight(html);
  const tables = new Map<
    string,
    { gender: Gender; format: MatchFormat; kind: string; table: IccTable }
  >();

  for (const match of flight.matchAll(/"items":\s*\[/g)) {
    const start = match.index! + match[0].length - 1;
    const raw = arrayAt(flight, start);
    if (!raw) continue;

    let items: IccWidgetItem[];
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) continue;
      items = parsed.filter(
        (item): item is IccWidgetItem =>
          !!item && typeof item === "object" && "compType" in item
      );
    } catch {
      continue;
    }

    for (const item of items) {
      const comp = item.compType;
      const mapping = comp ? GENDER_FORMAT[comp] : undefined;
      if (!mapping || !item.data) continue;

      for (const table of Object.values(item.data)) {
        if (!table || !Array.isArray(table.rank) || table.rank.length === 0) continue;
        const kind = String(table["rank-type"] ?? "");
        if (!kind) continue;
        // Each widget carries several categories; the compact card and the
        // expanded section can repeat a table, so keep the first copy per kind.
        const key = `${mapping.gender}:${mapping.format}:${kind}`;
        if (!tables.has(key)) tables.set(key, { ...mapping, kind, table });
      }
    }
  }

  const setsByKey = new Map<string, RankingSet>();
  for (const { gender, format, kind, table } of tables.values()) {
    const rows = table.rank ?? [];
    const asOf = String(table.rank_date ?? rows[0]?.rankdate ?? "");
    const setKey = `${gender}:${format}`;
    const set: RankingSet =
      setsByKey.get(setKey) ?? {
        gender,
        format,
        asOf,
        team: [],
        batting: [],
        bowling: [],
        allRounder: [],
      };
    if (!setsByKey.has(setKey)) setsByKey.set(setKey, set);

    rows.forEach((row, index) => {
      const pos = position(row.no, index + 1);
      const change = movement(row.change);

      if (kind.endsWith("-team")) {
        const rawName = String(row.team_name ?? row.Country ?? "Team");
        const name =
          gender === "women" && !/women/i.test(rawName) ? `${rawName} Women` : rawName;
        const teamRow: TeamRankingRow = {
          position: pos,
          name,
          code: String(row.shortname ?? row.Country ?? "—"),
          rating: number(row.Rating),
          points: number(row.Points),
          change,
        };
        set.team.push(teamRow);
        return;
      }

      const rawTeam = String(row.team_name ?? row.Country_name ?? "");
      const team =
        gender === "women" && rawTeam && !/women/i.test(rawTeam)
          ? `${rawTeam} Women`
          : rawTeam;
      const player: PlayerRankingRow = {
        position: pos,
        name: String(row["Player-name"] ?? "Player"),
        team,
        teamCode: String(row.Country ?? "—"),
        rating: number(row.Points) ?? 0,
        change,
        imageUrl: iccPlayerImage(row.Player_id),
      };

      if (kind.endsWith("-batting")) set.batting.push(player);
      else if (kind.endsWith("-bowling")) set.bowling.push(player);
      else if (kind.endsWith("-allrounder")) set.allRounder.push(player);
    });
  }

  return [...setsByKey.values()];
}

// ---------------------------------------------------------------------------
// Cache
//
// One ICC read yields both genders' tables but costs a ~1.5 MB download plus a
// JSON parse, so it must never run per request. The cache is per isolate (a
// Worker has no shared heap); the API response also carries s-maxage so the
// edge absorbs repeat traffic between isolates.
//
// - 6 hours: the tables change weekly.
// - Entries are keyed by gender and written only when that gender parsed to at
//   least one table, so a partial parse never hides a good one.
// - A failed refresh keeps the previous entries and hands them back as stale
//   data instead of reporting the rankings as unavailable.
// - Concurrent callers share one in-flight load.
// - A failure backs off for a minute so a blocked/failing source is not hit on
//   every request.
// ---------------------------------------------------------------------------

export const ICC_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const ICC_FAILURE_BACKOFF_MS = 60 * 1000;
const RANK_TYPE_MARKER = "rank-type";

export interface IccRankingsCache {
  /** One gender's tables: cached when fresh, loaded otherwise, stale on error. */
  get(gender: Gender): Promise<RankingSet[]>;
  /** Both genders, used to enrich scorecards with player portraits. */
  all(): Promise<RankingSet[]>;
  /** Synchronous snapshot, for tests and diagnostics. */
  peek(gender: Gender): readonly RankingSet[];
}

export interface IccRankingsCacheOptions {
  load: () => Promise<RankingSet[]>;
  ttlMs?: number;
  backoffMs?: number;
  now?: () => number;
}

export function createIccRankingsCache({
  load,
  ttlMs = ICC_CACHE_TTL_MS,
  backoffMs = ICC_FAILURE_BACKOFF_MS,
  now = Date.now,
}: IccRankingsCacheOptions): IccRankingsCache {
  const entries = new Map<Gender, { sets: RankingSet[]; at: number }>();
  let lastAttemptAt = 0;
  let failedAt = 0;
  let inflight: Promise<void> | null = null;

  const isFresh = (at: number) => at > 0 && now() - at < ttlMs;
  const read = (gender: Gender) => entries.get(gender)?.sets ?? [];
  const backingOff = () => failedAt > 0 && now() - failedAt < backoffMs;
  /** A load ran recently, so a missing gender means ICC has no table for it —
   *  not that we have not looked. Keeps a hole from re-fetching 1.5 MB. */
  const lookedRecently = () => isFresh(lastAttemptAt);

  async function refresh(): Promise<void> {
    const startedAt = now();
    try {
      const sets = await load();
      const grouped = new Map<Gender, RankingSet[]>();
      for (const set of sets) {
        const list = grouped.get(set.gender);
        if (list) list.push(set);
        else grouped.set(set.gender, [set]);
      }
      for (const [gender, list] of grouped) {
        if (list.length > 0) entries.set(gender, { sets: list, at: startedAt });
      }
      lastAttemptAt = startedAt;
      failedAt = 0;
    } catch {
      failedAt = now();
    }
  }

  function ensureLoad(): Promise<void> {
    if (!inflight) {
      inflight = refresh().finally(() => {
        inflight = null;
      });
    }
    return inflight;
  }

  return {
    async get(gender) {
      const entry = entries.get(gender);
      if (entry && isFresh(entry.at)) return entry.sets;
      if (inflight) {
        await inflight;
        return read(gender);
      }
      if (backingOff() || lookedRecently()) return read(gender);
      await ensureLoad();
      return read(gender);
    },

    async all() {
      const complete =
        entries.has("men") &&
        entries.has("women") &&
        isFresh(entries.get("men")!.at) &&
        isFresh(entries.get("women")!.at);
      if (!complete) {
        if (inflight) await inflight;
        else if (!backingOff() && !lookedRecently()) await ensureLoad();
      }
      return [...entries.values()].flatMap((entry) => entry.sets);
    },

    peek(gender) {
      return entries.get(gender)?.sets ?? [];
    },
  };
}

/** Name → ICC headshot. Used to enrich BCCI scorecards, whose rows carry no
 *  portrait but almost every international appears in a ranking table. Pass a
 *  team code to keep only that side's players. */
export async function fetchIccPlayerPhotos(teamCode?: string): Promise<Map<string, string>> {
  const sets = await fetchIccRankings();
  const photos = new Map<string, string>();
  for (const set of sets ?? []) {
    for (const row of [...set.batting, ...set.bowling, ...set.allRounder]) {
      if (!row.imageUrl) continue;
      if (teamCode && row.teamCode !== teamCode) continue;
      photos.set(playerNameKey(row.name), row.imageUrl);
    }
  }
  return photos;
}

/**
 * Reads the official page once per cache window and returns only tables the
 * parser understood. Throws on a network error, a non-OK response, or markup
 * that no longer carries a ranking table — the cache turns any of those into
 * stale data when it has some.
 */
async function loadIccRankings(): Promise<RankingSet[]> {
  const response = await fetch(ICC_RANKINGS_URL, {
    next: { revalidate: REVALIDATE_SECONDS },
    headers: {
      Accept: "text/html",
      // ICC's edge (Akamai) rejects a browser UA sent from a non-browser TLS
      // client with a flat 403 "Access Denied" — which is what a Worker or
      // Node fetch looks like. An honest bot UA is served the normal page.
      "User-Agent": "ReelHouseBot/1.0 (+https://reelhouse.me)",
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`ICC rankings responded ${response.status}`);
  const html = await response.text();
  // Cheap guard before the expensive extraction: an error page or a markup
  // change never reaches the flight decoder and the JSON scan.
  if (!html.includes(RANK_TYPE_MARKER)) throw new Error("ICC rankings markup changed");
  const sets = parseIccRankings(html);
  if (sets.length === 0) throw new Error("ICC rankings payload did not parse");
  return sets;
}

const rankingsCache = createIccRankingsCache({ load: loadIccRankings });

/**
 * Both genders' tables. `null` means nothing has ever parsed successfully;
 * otherwise the cached data (possibly stale) is returned and the cache decides
 * whether a refresh is due.
 */
export async function fetchIccRankings(): Promise<RankingSet[] | null> {
  const sets = await rankingsCache.all();
  return sets.length > 0 ? sets : null;
}

/** One gender's tables, served from cache when fresh and refreshed at most once
 *  per cache window. */
export async function fetchIccRankingsFor(gender: Gender): Promise<RankingSet[]> {
  return rankingsCache.get(gender);
}
