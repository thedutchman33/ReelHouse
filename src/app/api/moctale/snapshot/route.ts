import { NextResponse } from "next/server";
import {
  MOCTALE_SNAPSHOT_CACHE_S,
  getMoctaleSnapshot,
} from "@/lib/moctale-server";
import { getMediaDetail } from "@/lib/tmdb";
import type { MediaType } from "@/types";

// Moctale snapshot for one title, for pages that must not wait on the scrape.
//
// /watch/[type]/[id] is rendered per request (it reads ?s/?e/?t) and used to
// await getMoctaleSnapshot() before sending the player HTML — a cold scrape is
// ~0.8–1.1s. The insights card it feeds sits below the player, so the page now
// renders immediately and this route supplies the same snapshot afterwards.
//
// The response is the exact parsed snapshot the server pages use (no cookie,
// no session, no raw HTML). It is a fixed record of community votes, so it is
// cached for a year at the edge — the same window as the server's own snapshot
// cache — and a title is scraped once instead of once an hour.
export const runtime = "nodejs";

const ALLOWED_TYPES: readonly MediaType[] = ["movie", "tv", "anime"];

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");
  const id = Number(searchParams.get("id"));

  if (
    !type ||
    !ALLOWED_TYPES.includes(type as MediaType) ||
    !Number.isFinite(id) ||
    id <= 0
  ) {
    return NextResponse.json(
      { error: "type must be movie|tv|anime and id a positive number" },
      { status: 400 }
    );
  }

  // getMediaDetail is the same call the page makes (and is fetch-cached), so
  // the snapshot key — title + release year — matches the page's exactly.
  const media = await getMediaDetail(type as MediaType, id);
  if (!media) {
    return NextResponse.json(null, {
      headers: { "cache-control": "public, s-maxage=300" },
    });
  }

  const snapshot = await getMoctaleSnapshot(media);
  return NextResponse.json(snapshot, {
    headers: {
      // A found snapshot never needs to be recomputed, so hold it for the same
      // year as the server cache. "Not on Moctale" keeps the short window: a
      // title Moctale adds later must not stay blank for a year.
      "cache-control": snapshot
        ? `public, s-maxage=${MOCTALE_SNAPSHOT_CACHE_S}, stale-while-revalidate=${MOCTALE_SNAPSHOT_CACHE_S}`
        : "public, s-maxage=300",
    },
  });
}
