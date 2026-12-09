// ---------------------------------------------------------------------------
// Release calendar (/calendar).
// ---------------------------------------------------------------------------
import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import CalendarView from "@/components/calendar/CalendarView";
import {
  filterFromType,
  monthForOffset,
  parseMonthOffset,
  resolveSelectedDate,
  sortCalendarItems,
  type CalendarRelease,
} from "@/lib/calendar";
import { useApi } from "../lib/api";

interface CalendarData {
  month: ReturnType<typeof monthForOffset>;
  items: CalendarRelease[];
  counts: { all: number; movies: number; series: number; episodes: number };
}

export function CalendarPage() {
  const params = useSearchParams();
  const monthOffset = parseMonthOffset(params.get("m"));
  const month = monthForOffset(monthOffset);
  const selectedDate = resolveSelectedDate(month, params.get("d") ?? undefined);
  const filter = filterFromType(params.get("type") ?? undefined);
  const view = params.get("view") === "tracking" ? "tracking" : "calendar";
  const { data } = useApi<CalendarData>(`/api/release-calendar?m=${monthOffset}`);
  // CALENDAR_EPISODE_PARTS is 2: hooks cannot loop, so the two slices are
  // explicit. They run in parallel with the base, and the view merges them as
  // they land instead of waiting for one 24-show payload.
  const { data: episodesA } = useApi<CalendarData>(
    `/api/release-calendar/episodes?m=${monthOffset}&part=1`
  );
  const { data: episodesB } = useApi<CalendarData>(
    `/api/release-calendar/episodes?m=${monthOffset}&part=2`
  );

  const merged = useMemo<CalendarData | null>(() => {
    if (!data) return null;
    const seen = new Set<string>();
    const items = sortCalendarItems(
      [
        ...data.items,
        ...(episodesA?.items ?? []),
        ...(episodesB?.items ?? []),
      ].filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      })
    );
    return {
      month: data.month,
      items,
      counts: {
        all: items.length,
        movies: items.filter((item) => item.kind === "movie").length,
        series: items.filter((item) => item.kind === "series").length,
        episodes: items.filter((item) => item.kind === "episode").length,
      },
    };
  }, [data, episodesA, episodesB]);

  const initial: CalendarData =
    view === "tracking" || !merged
      ? { month, items: [], counts: { all: 0, movies: 0, series: 0, episodes: 0 } }
      : merged;

  return (
    <CalendarView
      key={`${month}:${view}:${selectedDate}:${filter}`}
      initial={initial as never}
      initialView={view}
      monthOffset={monthOffset}
      initialSelectedDate={selectedDate}
      initialFilter={filter}
    />
  );
}
