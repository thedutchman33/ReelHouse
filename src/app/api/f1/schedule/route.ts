import { NextResponse } from "next/server";
import { getF1FallbackSchedule, getF1Schedule } from "@/lib/f1";

// F1 season model for the /f1 page: race weekends, their sessions, the next
// round and the next session anywhere on the calendar. Accepts ?year= for the
// session centre's year dropdown (OpenF1 covers 2023 onward); defaults to the
// current year.
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const yearParam = Number(searchParams.get("year"));
  const year = Number.isFinite(yearParam) && yearParam > 2000 ? yearParam : undefined;
  // The session centre asks for the archive calendar on historical seasons:
  // its deterministic keys route round to GP-Tempo, which answers even when
  // OpenF1 refuses historical session lookups from Worker egress.
  const archive = searchParams.get("calendar") === "archive";
  const schedule = archive
    ? await getF1FallbackSchedule(year ?? new Date().getUTCFullYear())
    : await getF1Schedule(year);
  if (!schedule) {
    return NextResponse.json(
      { error: "f1_schedule_unavailable", rounds: [] },
      { status: 502 }
    );
  }
  // The calendar only changes between rounds, so keep it at the edge for ten
  // minutes and allow a day of stale serving. During OpenF1's live-session
  // lockout the fallback is therefore computed once per edge location, not on
  // every cold visit. A fresh isolate pays 5–30 ms to inflate the snapshot, so
  // halving the miss rate is worth more than five minutes of extra freshness.
  return NextResponse.json(schedule, {
    headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=86400" },
  });
}
