import { NextResponse } from "next/server";
import { parseBrowseFilters, searchParamsToRecord } from "@/lib/browse";
import { getBrowseResults } from "@/lib/tmdb";

// Browse results API — powers the static Movies / TV Shows / Anime / Browse
// shells. The pages themselves are prerendered (no server data dependency), and
// this route delivers the grid JSON client-side. Every combination is edge-
// cached for six hours, which is what makes repeat filter picks instant.

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const filters = parseBrowseFilters(searchParamsToRecord(searchParams));

  try {
    const page = await getBrowseResults(filters);
    return NextResponse.json(page, {
      headers: {
        "Cache-Control": "public, s-maxage=21600, stale-while-revalidate=86400",
      },
    });
  } catch {
    return NextResponse.json(
      { items: [], page: 1, totalPages: 0, error: "browse_failed" },
      { status: 502 }
    );
  }
}
