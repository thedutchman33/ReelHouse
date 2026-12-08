import { NextResponse } from "next/server";
import { getSeasonPayload, getSeasons, type SeasonPayload } from "@/lib/standings";
import { F1_STANDINGS_2026_GZ } from "@/data/f1-standings-2026";
import { gunzipJson } from "@/lib/gzip-json";

// Championship data changes only after a race, so the route caches hard at the
// edge. The data layer keeps a short in-process cache for the season itself
// (Jolpica pages are 100 rows, so one season is a handful of requests).
export const revalidate = 600;

interface StandingsSnapshot {
  season: number;
  seasons: number[];
  payload: unknown;
}

let snapshot: StandingsSnapshot | null = null;
let snapshotRequest: Promise<StandingsSnapshot | null> | null = null;

async function standingsSnapshot(): Promise<StandingsSnapshot | null> {
  if (snapshot) return snapshot;
  snapshotRequest ??= gunzipJson<StandingsSnapshot>(F1_STANDINGS_2026_GZ).catch(() => null);
  snapshot = await snapshotRequest;
  return snapshot;
}

/**
 * The championship table for a season. Between one year's finale and the next
 * year's first race the calendar year has rolled over but the feed has no
 * standings for it yet: keep the latest completed season on screen instead of
 * returning an empty table (or a 502 on the new season's key).
 */
async function championshipSeason(
  season: number
): Promise<{ season: number; payload: SeasonPayload }> {
  try {
    const payload = await getSeasonPayload(season);
    if (payload.driverStandings.length > 0 || season <= 1950) return { season, payload };
    try {
      const previous = await getSeasonPayload(season - 1);
      if (previous.driverStandings.length) return { season: season - 1, payload: previous };
    } catch {
      /* fall through to the bundled last-season table */
    }
    // No results yet and the preceding season could not be read: the snapshot
    // is still better than an empty championship for the new year.
    const fallback = await standingsSnapshot();
    if (fallback?.season === season - 1) {
      return { season: fallback.season, payload: fallback.payload as SeasonPayload };
    }
    // No results anywhere yet — the empty table is the honest answer.
    return { season, payload };
  } catch (error) {
    const fallback = await standingsSnapshot();
    if (fallback && (season === fallback.season || season === fallback.season + 1)) {
      return { season: fallback.season, payload: fallback.payload as SeasonPayload };
    }
    throw error;
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const requested = Number(url.searchParams.get("season"));
  const currentYear = new Date().getUTCFullYear();
  const season =
    Number.isFinite(requested) && requested >= 1950 && requested <= currentYear + 1
      ? requested
      : currentYear;

  try {
    // The season list is only the selector's options; a failure there must not
    // hide a perfectly good championship table.
    const [seasons, resolved] = await Promise.all([
      getSeasons().catch(() => [] as number[]),
      championshipSeason(season),
    ]);
    return NextResponse.json(
      {
        season: resolved.season,
        // Offer no season the table can't be built for (e.g. next year before
        // its opener).
        seasons: seasons.filter((s) => s <= resolved.season),
        payload: resolved.payload,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
        },
      }
    );
  } catch (error) {
    // Jolpica rate-limits Cloudflare's shared egress (429) while Vercel's cache
    // keeps production answering. The bundled 2026 table is the same real
    // championship data, so the tab still renders; refresh it with:
    //   curl -s https://reelhouse.me/api/f1/standings?season=2026 -o public/data/f1-standings-2026.json
    // then regenerate src/data/f1-standings-2026.ts (gzip+base64).
    const fallback = await standingsSnapshot();
    if (fallback && (season === fallback.season || season === fallback.season + 1)) {
      return NextResponse.json(
        {
          ...fallback,
          seasons: fallback.seasons.filter((s) => s <= fallback.season),
          fallback: true,
        },
        {
          headers: {
            "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800",
          },
        }
      );
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Standings unavailable", season },
      { status: 502 }
    );
  }
}
