// ---------------------------------------------------------------------------
// Section pages.
//
// These routes were already client-driven in the Next app: the page was a static
// shell and the dashboard fetched /api/* itself. Porting them is therefore a
// straight copy of the shell markup — the dashboards are untouched.
// ---------------------------------------------------------------------------
import CricketDashboard from "@/components/cricket/CricketDashboard";
import SectionLiveStamp from "@/components/live/SectionLiveStamp";
import F1Dashboard from "@/components/f1/F1Dashboard";
import GamesHub from "@/components/games/GamesHub";
import RevibePage from "@/components/revibe/RevibePage";
import WhatsNewView from "@/components/whats-new/WhatsNewView";
import NotificationsPage from "@/components/notifications/NotificationsPage";
import SettingsView from "@/components/settings/SettingsView";
import MyListHub from "@/components/library/MyListHub";
import CalendarView from "@/components/calendar/CalendarView";
import {
  filterFromType,
  monthForOffset,
  parseMonthOffset,
  resolveSelectedDate,
} from "@/lib/calendar";
import { useSearchParams } from "next/navigation";
import { useApi } from "../lib/api";

export function CricketPage() {
  return (
    <div className="cricket-page f1-root relative isolate -mt-[var(--rh-nav-h)] min-h-screen overflow-hidden pt-[var(--rh-nav-h)]">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/cricket/brand/bcci-logo.svg"
          alt=""
          draggable={false}
          className="absolute -right-[8%] top-[8%] w-[min(880px,90vw)] max-w-none select-none opacity-[0.055] [mask-image:radial-gradient(62%_62%_at_50%_45%,#000_30%,transparent_100%)]"
        />
        <div className="absolute inset-0 bg-[radial-gradient(1200px_700px_at_70%_-10%,rgba(29,80,158,0.1),transparent_65%)]" />
      </div>

      <div className="container-rh pb-12 pt-14">
        <header className="relative mb-8">
          <p className="eyebrow flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-[#3f78d8] shadow-[0_0_6px_rgb(63_120_216/0.8)]"
            />
            India · International
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3 sm:gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/cricket/brand/bcci-logo.svg"
              alt=""
              width={44}
              height={44}
              draggable={false}
              className="h-10 w-10 shrink-0 object-contain sm:h-12 sm:w-12"
            />
            <div className="min-w-0">
              <SectionLiveStamp kind="cricket" />
              <h1 className="font-f1 text-4xl font-bold uppercase leading-none tracking-wide text-[#8fb4ec] sm:text-5xl">
                Cricket
              </h1>
            </div>
          </div>
        </header>
        <CricketDashboard />
      </div>
    </div>
  );
}

export function F1Page() {
  return (
    <div className="f1-root relative isolate container-rh pt-14 pb-8">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/f1/brand/f1-logo.svg"
          alt=""
          draggable={false}
          className="absolute -right-[12%] top-[6%] w-[min(1340px,118vw)] max-w-none select-none opacity-[0.065] [filter:brightness(0)_invert(1)] [mask-image:radial-gradient(62%_62%_at_50%_45%,#000_32%,transparent_100%)]"
        />
      </div>

      <header className="relative mb-8">
        <p className="eyebrow">Motorsport · Live Data</p>
        <div className="mt-2 flex flex-wrap items-center gap-3 sm:gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/f1/brand/f1-logo.svg"
            alt="Formula 1 logo"
            width={120}
            height={30}
            draggable={false}
            className="h-9 w-auto shrink-0 sm:h-11"
          />
          <div className="min-w-0">
            <SectionLiveStamp kind="f1" />
            <h1 className="font-f1 text-4xl font-bold uppercase leading-none tracking-wide text-[#e10600] sm:text-5xl">
              Formula 1
            </h1>
          </div>
        </div>
        <p className="mt-2 text-sm text-muted">
          Race weekends, session countdowns and live driver telemetry — real OpenF1 data.
        </p>
      </header>
      <F1Dashboard />
    </div>
  );
}

export function GamesPage() {
  const { data, loading } = useApi<Parameters<typeof GamesHub>[0]["feed"]>("/api/games");

  return (
    <div className="games-accent relative isolate min-h-screen overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(1100px_620px_at_74%_-10%,rgba(250,204,21,0.10),transparent_65%)]" />
        <div className="absolute inset-0 opacity-[0.05] [background-image:linear-gradient(to_right,#fff_1px,transparent_1px),linear-gradient(to_bottom,#fff_1px,transparent_1px)] [background-size:64px_64px] [mask-image:radial-gradient(72%_58%_at_50%_16%,#000_8%,transparent_100%)]" />
      </div>

      <div className="container-rh pb-14 pt-14">
        <header className="relative mb-8">
          <p className="eyebrow flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_6px_rgb(250_204_21/0.8)]"
            />
            Browser · Auto-synced
          </p>

          <div className="mt-2 flex flex-wrap items-end gap-x-4 gap-y-2">
            <h1 className="font-display text-4xl font-black uppercase leading-none tracking-wide text-white sm:text-5xl">
              Games
            </h1>
            <p className="pb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent/80">
              Play in your browser
            </p>
          </div>

          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            Decompiled, recompiled and reverse-engineered games, plus the wider
            world of web ports — all launchable from a tab.
          </p>
        </header>

        {data ? (
          <GamesHub feed={data} />
        ) : (
          loading && (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {Array.from({ length: 10 }).map((_, index) => (
                <div key={index} className="aspect-[4/3] animate-pulse rounded-xl bg-white/5" />
              ))}
            </div>
          )
        )}
      </div>
    </div>
  );
}

export function RevibeRoute() {
  return <RevibePage />;
}

export function WhatsNewPage() {
  return (
    <div className="red-accent relative isolate min-h-screen overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(900px_500px_at_30%_-10%,rgba(255,255,255,0.04),transparent_60%)]"
      />
      <WhatsNewView />
    </div>
  );
}

export function NotificationsRoute() {
  return <NotificationsPage />;
}

export function SettingsPage() {
  return (
    <div className="red-accent">
      <SettingsView />
    </div>
  );
}

export function MyListPage({ collection }: { collection?: string }) {
  const active = collection ?? "watchlist";
  const { data } = useApi<{ weekCount: number }>("/api/release-week");
  return (
    <div className="red-accent">
      <MyListHub
        key={active}
        activeCollection={active}
        weekCount={data?.weekCount ?? 0}
      />
    </div>
  );
}

interface CalendarData {
  month: ReturnType<typeof monthForOffset>;
  items: unknown[];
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

  const initial: CalendarData =
    view === "tracking" || !data
      ? { month, items: [], counts: { all: 0, movies: 0, series: 0, episodes: 0 } }
      : data;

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
