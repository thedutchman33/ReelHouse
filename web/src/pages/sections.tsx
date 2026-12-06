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
  sortCalendarItems,
  type CalendarRelease,
} from "@/lib/calendar";
import MediaGrid from "@/components/media/MediaGrid";
import OttLogo from "@/components/ott/OttLogo";
import OttCatalogSearch from "@/components/browse/OttCatalogSearch";
import PlaybackContainer from "@/components/playback/PlaybackContainer";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/player/icons";
import { placeholderArt } from "@/lib/utils";
import { useSearchParams, useRouter } from "next/navigation";
import { useEffect, useMemo } from "react";
import type { MediaSummary, PlaybackServer } from "@/types";
import { Link } from "../router";
import { useApi } from "../lib/api";
import { usePageTitle } from "../lib/page-title";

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
  items: CalendarRelease[];
  counts: { all: number; movies: number; series: number; episodes: number };
}

// ---------------------------------------------------------------------------
// OTT directory
// ---------------------------------------------------------------------------

interface FeaturedProvider {
  id: number;
  name: string;
  logoUrl: string;
}

export function OttIndexPage() {
  const { data, loading } = useApi<{ providers: FeaturedProvider[] }>("/api/ott");
  const providers = data?.providers ?? [];

  return (
    <div className="container-rh py-8">
      <p className="eyebrow">Browse by service</p>
      <h1 className="mt-1 font-display text-4xl uppercase leading-none tracking-wide sm:text-5xl">
        OTT
      </h1>
      <p className="mt-2 max-w-xl text-sm text-muted">
        Availability reflects TMDB OTT data for the US region. Cards open the
        titles that TMDB lists for each service.
      </p>

      {providers.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-white/15 bg-surface/40 px-6 py-16 text-center">
          <p className="text-lg font-semibold text-text">
            {loading ? "Loading OTT platforms…" : "OTT data unavailable"}
          </p>
          {!loading && (
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
              The metadata source did not return OTT data for this region. Add a
              TMDB API key to enable it.
            </p>
          )}
        </div>
      ) : (
        <div className="mt-8 flex flex-wrap gap-3">
          {providers.map((p) => (
            <Link
              key={p.id}
              href={`/ott/${p.id}`}
              aria-label={`Browse titles on ${p.name}`}
              className="group flex h-[80px] w-[164px] items-center justify-center overflow-hidden rounded-[14px] border border-white/[0.06] bg-surface transition-transform duration-200 hover:-translate-y-0.5"
            >
              <OttLogo
                name={p.name}
                fallbackSrc={p.logoUrl}
                className="h-full w-full px-4 py-3 sm:px-5 sm:py-4"
              />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

interface OttCatalogPayload {
  redirectTo?: string;
  provider: { id: number; name: string; logoUrl: string };
  items: MediaSummary[];
  page: number;
  q: string;
  region: string;
  hasNext: boolean;
}

export function OttCatalogPage({ id }: { id: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const page = Math.max(1, Number(params.get("page")) || 1);
  const q = (params.get("q") ?? "").trim();
  const { data, error } = useApi<OttCatalogPayload>(
    `/api/ott/${encodeURIComponent(id)}?page=${page}&q=${encodeURIComponent(q)}`
  );

  // A reseller catalog resolves to the brand's flagship page, exactly as the
  // server-side redirect did.
  useEffect(() => {
    if (data?.redirectTo) router.replace(data.redirectTo);
  }, [data?.redirectTo, router]);

  if (data?.redirectTo) return null;

  if (error || (data && !data.provider)) {
    return (
      <div className="container-rh py-8">
        <div className="rounded-xl border border-dashed border-white/15 bg-surface/40 px-6 py-16 text-center">
          <p className="text-lg font-semibold text-text">OTT platform not found</p>
          <Link href="/ott" className="btn-ghost mt-6">
            All OTT platforms
          </Link>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="container-rh py-8">
        <div className="h-16 w-24 animate-pulse rounded-xl bg-white/5" />
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 12 }).map((_, index) => (
            <div key={index} className="aspect-[2/3] animate-pulse rounded-lg bg-white/5" />
          ))}
        </div>
      </div>
    );
  }

  const { provider, items } = data;
  const pageHref = (p: number) =>
    q ? `/ott/${provider.id}?page=${p}&q=${encodeURIComponent(q)}` : `/ott/${provider.id}?page=${p}`;

  return (
    <div className="container-rh py-8">
      <nav aria-label="Breadcrumb" className="mb-4 text-xs text-muted">
        <Link href="/ott" className="transition hover:text-text">
          OTT
        </Link>
        <span className="mx-1.5">/</span>
        <span className="text-text/80">{provider.name}</span>
      </nav>
      <div className="flex items-center gap-4">
        <div className="flex h-16 w-24 shrink-0 items-center justify-center rounded-xl border border-white/[0.06] bg-surface p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={provider.logoUrl}
            alt={provider.name}
            className="max-h-full max-w-full object-contain"
            draggable={false}
          />
        </div>
        <div>
          <p className="eyebrow">Where to watch · {data.region}</p>
          <h1 className="mt-1 font-display text-3xl uppercase tracking-wide sm:text-4xl">
            {provider.name}
          </h1>
        </div>
      </div>

      <OttCatalogSearch providerId={provider.id} initialQuery={q} />

      <div className="mt-6">
        {q && items.length > 0 && (
          <p className="mb-4 text-sm text-muted">
            {items.length} result{items.length === 1 ? "" : "s"} matching “{q}” in {provider.name}
          </p>
        )}
        {items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/15 bg-surface/40 px-6 py-14 text-center text-sm text-muted">
            {q
              ? `Nothing in ${provider.name}'s catalog matches “${q}”.`
              : "No titles returned for this OTT platform right now."}
          </p>
        ) : (
          <MediaGrid items={items} />
        )}
      </div>

      {(data.page > 1 || data.hasNext) && (
        <nav className="mt-8 flex items-center justify-center gap-3" aria-label="Pagination">
          {data.page > 1 ? (
            <Link href={pageHref(data.page - 1)} className="btn-ghost h-9 px-4">
              <ChevronLeftIcon size={16} />
              Previous
            </Link>
          ) : (
            <span className="btn-ghost h-9 cursor-not-allowed px-4 opacity-40" aria-disabled="true">
              <ChevronLeftIcon size={16} />
              Previous
            </span>
          )}
          <span className="text-sm text-muted">{data.page}</span>
          {data.hasNext ? (
            <Link href={pageHref(data.page + 1)} className="btn-ghost h-9 px-4">
              Next
              <ChevronRightIcon size={16} />
            </Link>
          ) : (
            <span className="btn-ghost h-9 cursor-not-allowed px-4 opacity-40" aria-disabled="true">
              Next
              <ChevronRightIcon size={16} />
            </span>
          )}
        </nav>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Live channels (/watch/f1, /watch/cricket)
// ---------------------------------------------------------------------------

export function WatchLivePage({ kind }: { kind: "f1" | "cricket" }) {
  const { data } = useApi<{ plan: { servers: PlaybackServer[] }; preconnect: string | null }>(
    `/api/live-plan?kind=${kind}`
  );

  const title = kind === "f1" ? "Formula 1 Live" : "Cricket Live";
  usePageTitle(`${title} Watch | REELHOUSE`);
  const media: MediaSummary = {
    id: kind === "f1" ? "f1-live" : "cricket-live",
    tmdbId: 0,
    type: kind,
    title,
    posterUrl: placeholderArt({ title, type: kind }),
    backdropUrl: placeholderArt({ title, type: kind, variant: "backdrop" }),
    genres: [kind === "f1" ? "Motorsport" : "Cricket"],
    overview:
      kind === "f1"
        ? "Live Formula 1 coverage. Choose a server below to start watching."
        : "Live cricket coverage. Choose a server below to start watching.",
  };

  if (!data) {
    return (
      <div className="container-rh py-24">
        <div className="aspect-video w-full animate-pulse rounded-xl bg-white/5" />
      </div>
    );
  }

  return (
    <>
      {data.preconnect && (
        <>
          <link rel="preconnect" href={data.preconnect} />
          <link rel="dns-prefetch" href={data.preconnect} />
        </>
      )}
      <PlaybackContainer
        type={kind}
        media={media}
        seasons={[]}
        plan={data.plan as never}
        backHref={`/${kind}`}
      />
    </>
  );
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
