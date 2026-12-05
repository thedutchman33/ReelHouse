import { NextResponse } from "next/server";
import { getSeasonPayload, getSeasons } from "@/lib/standings";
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
    const [payload, seasons] = await Promise.all([
      getSeasonPayload(season),
      getSeasons().catch(() => [] as number[]),
    ]);
    return NextResponse.json(
      { season, seasons, payload },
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
    if (fallback && season === fallback.season) {
      return NextResponse.json(
        { ...fallback, fallback: true },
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
